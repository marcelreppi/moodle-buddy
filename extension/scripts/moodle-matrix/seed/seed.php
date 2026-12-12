<?php
// Seeds the content described in content.json through Moodle's own data generators and
// prints a JSON manifest with the ids Moodle assigned.
//
// Runs inside the web container as www-data:
//   php /opt/moodle-matrix/seed.php
//
// The same file has to work from Moodle 3.9 on PHP 7.4 up to the development branch, so it
// sticks to APIs that exist everywhere and probes for the few that do not.

define('CLI_SCRIPT', true);

require('/var/www/html/config.php');
require_once($CFG->libdir . '/clilib.php');
require_once($CFG->libdir . '/filelib.php');
require_once($CFG->libdir . '/resourcelib.php');
require_once($CFG->dirroot . '/course/lib.php');
require_once($CFG->dirroot . '/course/modlib.php');
require_once($CFG->dirroot . '/mod/assign/locallib.php');
require_once($CFG->libdir . '/testing/generator/lib.php');

// Every timestamp that Moodle prints on a page is pinned, so that pages do not depend on
// the day they were captured. Both dates are far away from any capture date.
define('MATRIX_PAST', 1577880000);          // 2020-01-01 12:00 UTC.
define('MATRIX_FUTURE', 2051222400);        // 2035-01-01 00:00 UTC.
define('MATRIX_COURSE_START', 1704067200);  // Monday 2024-01-01 00:00 UTC.

/**
 * Deterministic content for a seeded file. Only the name and type matter to the parser.
 */
function matrix_file_content(string $name): string {
    switch (strtolower(pathinfo($name, PATHINFO_EXTENSION))) {
        case 'pdf':
            return "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n"
                . "2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n";
        case 'png':
            return base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA'
                . '60e6kgAAAABJRU5ErkJggg==');
        case 'zip':
        case 'docx':
            return "PK\x05\x06" . str_repeat("\x00", 18);
        default:
            return "Moodle Buddy matrix file: {$name}\n";
    }
}

/**
 * Stores files in a file area.
 *
 * @param array $files list of ['name' => ..., 'path' => ...]
 */
function matrix_store_files(int $contextid, string $component, string $area, int $itemid, array $files): void {
    $fs = get_file_storage();
    foreach ($files as $file) {
        $fs->create_file_from_string([
            'contextid' => $contextid,
            'component' => $component,
            'filearea' => $area,
            'itemid' => $itemid,
            'filepath' => isset($file['path']) ? $file['path'] : '/',
            'filename' => $file['name'],
            'timecreated' => MATRIX_PAST,
            'timemodified' => MATRIX_PAST,
        ], matrix_file_content($file['name']));
    }
}

/**
 * Puts files into a new draft area of the current user, the way a file picker would.
 */
function matrix_draft(array $files): int {
    global $USER;
    $draftid = file_get_unused_draft_itemid();
    matrix_store_files(context_user::instance($USER->id)->id, 'user', 'draft', $draftid, $files);
    return $draftid;
}

/**
 * The URL Moodle itself builds for a stored file. Goes into the manifest as ground truth.
 */
function matrix_file_url(int $contextid, string $component, string $area, $itemid, array $file): string {
    $path = isset($file['path']) ? $file['path'] : '/';
    return moodle_url::make_pluginfile_url($contextid, $component, $area, $itemid, $path, $file['name'])->out(false);
}

function matrix_availability(int $from, bool $show): string {
    return json_encode([
        'op' => '&',
        'c' => [['type' => 'date', 'd' => '>=', 't' => $from]],
        'showc' => [$show],
    ]);
}

/**
 * Creates one module from its definition and records it in the manifest.
 */
function matrix_create_module($generator, stdClass $course, int $sectionnum, string $sectionkey,
        array $def, array &$out, array $users, array $features) {
    global $DB;

    if (isset($def['requires']) && empty($features[$def['requires']])) {
        return;
    }

    $type = $def['type'];
    $record = [
        'course' => $course->id,
        'section' => $sectionnum,
        'introformat' => FORMAT_HTML,
    ];
    if (isset($def['name'])) {
        $record['name'] = $def['name'];
        $record['intro'] = '<p>' . s($def['name']) . ' (matrix seed).</p>';
    }

    $access = isset($def['access']) ? $def['access'] : 'open';
    if ($access === 'hidden') {
        $record['visible'] = 0;
    } else if ($access === 'restricted-shown') {
        $record['availability'] = matrix_availability(MATRIX_FUTURE, true);
    } else if ($access === 'restricted-hidden') {
        $record['availability'] = matrix_availability(MATRIX_FUTURE, false);
    } else if ($access === 'restriction-met') {
        $record['availability'] = matrix_availability(MATRIX_PAST, true);
    }

    switch ($type) {
        case 'resource':
            $record['files'] = matrix_draft([['name' => $def['file']]]);
            $display = isset($def['display']) ? $def['display'] : 'auto';
            $displays = [
                'auto' => RESOURCELIB_DISPLAY_AUTO,
                'embed' => RESOURCELIB_DISPLAY_EMBED,
                'popup' => RESOURCELIB_DISPLAY_POPUP,
                'download' => RESOURCELIB_DISPLAY_DOWNLOAD,
            ];
            $record['display'] = $displays[$display];
            if ($display === 'popup') {
                $record['popupwidth'] = 620;
                $record['popupheight'] = 450;
            }
            break;
        case 'label':
            $record['intro'] = $def['text'];
            break;
        case 'page':
            $record['content'] = $def['text'];
            $record['contentformat'] = FORMAT_HTML;
            break;
        case 'folder':
            $record['files'] = matrix_draft($def['files']);
            $record['display'] = $def['display'] === 'inline' ? 1 : 0;
            $record['showexpanded'] = 1;
            $record['showdownloadfolder'] = 1;
            $record['forcedownload'] = 1;
            break;
        case 'url':
            $record['externalurl'] = $def['externalurl'];
            $record['display'] = RESOURCELIB_DISPLAY_AUTO;
            break;
        case 'assign':
            $record['introattachments'] = matrix_draft($def['introAttachments']);
            $record['assignsubmission_file_enabled'] = 1;
            $record['assignsubmission_file_maxfiles'] = 5;
            $record['assignsubmission_file_maxsizebytes'] = 0;
            $record['assignsubmission_onlinetext_enabled'] = 1;
            $record['submissiondrafts'] = 0;
            $record['duedate'] = 0;
            break;
    }

    $instance = $generator->create_module($type, $record);
    $cmid = (int) $instance->cmid;
    $context = context_module::instance($cmid);

    $info = [
        'type' => $type,
        'cmid' => $cmid,
        'contextId' => (int) $context->id,
        'instanceId' => (int) $instance->id,
        'sectionKey' => $sectionkey,
    ];

    switch ($type) {
        case 'resource':
            $out['files'][$def['key']] = [
                'name' => $def['file'],
                'url' => matrix_file_url($context->id, 'mod_resource', 'content', $instance->revision,
                    ['name' => $def['file']]),
            ];
            break;
        case 'label':
            if (!empty($def['files'])) {
                matrix_store_files($context->id, 'mod_label', 'intro', 0, $def['files']);
                foreach ($def['files'] as $file) {
                    // Intro files are addressed without an item id.
                    $out['files'][$file['key']] = [
                        'name' => $file['name'],
                        'url' => matrix_file_url($context->id, 'mod_label', 'intro', null, $file),
                    ];
                }
            }
            break;
        case 'page':
            if (!empty($def['files'])) {
                matrix_store_files($context->id, 'mod_page', 'content', 0, $def['files']);
                foreach ($def['files'] as $file) {
                    $out['files'][$file['key']] = [
                        'name' => $file['name'],
                        'url' => matrix_file_url($context->id, 'mod_page', 'content', $instance->revision, $file),
                    ];
                }
            }
            break;
        case 'folder':
            foreach ($def['files'] as $file) {
                $out['files'][$file['key']] = [
                    'name' => $file['name'],
                    'url' => matrix_file_url($context->id, 'mod_folder', 'content', $instance->revision, $file),
                ];
            }
            break;
        case 'assign':
            foreach ($def['introAttachments'] as $file) {
                $out['files'][$file['key']] = [
                    'name' => $file['name'],
                    'url' => matrix_file_url($context->id, 'mod_assign', 'introattachment', 0, $file),
                ];
            }
            if (!empty($def['submission'])) {
                // The student hands in through the same API the submission form uses.
                $admin = $GLOBALS['USER'];
                \core\session\manager::set_user($users['student']);
                $cm = get_coursemodule_from_id('assign', $cmid, 0, false, MUST_EXIST);
                $assign = new assign($context, $cm, $course);
                $data = (object) [
                    'id' => $cmid,
                    'userid' => $users['student']->id,
                    'files_filemanager' => matrix_draft($def['submission']),
                    'onlinetext_editor' => [
                        'text' => '<p>Matrix submission text.</p>',
                        'format' => FORMAT_HTML,
                        'itemid' => file_get_unused_draft_itemid(),
                    ],
                ];
                $notices = [];
                if (!$assign->save_submission($data, $notices)) {
                    throw new moodle_exception('Assignment submission failed: ' . implode(' ', $notices));
                }
                \core\session\manager::set_user($admin);
                $submission = $DB->get_record('assign_submission',
                    ['assignment' => $instance->id, 'userid' => $users['student']->id, 'latest' => 1], '*', MUST_EXIST);
                $info['submissionId'] = (int) $submission->id;
                foreach ($def['submission'] as $file) {
                    $out['files'][$file['key']] = [
                        'name' => $file['name'],
                        'url' => matrix_file_url($context->id, 'assignsubmission_file', 'submission_files',
                            $submission->id, $file),
                    ];
                }
            }
            break;
        case 'book':
            $generator->get_plugin_generator('mod_book')->create_chapter([
                'bookid' => $instance->id,
                'title' => 'First chapter',
                'content' => '<p>Matrix chapter.</p>',
            ]);
            break;
        case 'subsection':
            // A subsection owns a delegated course section that holds its activities.
            $delegated = $DB->get_record('course_sections',
                ['course' => $course->id, 'component' => 'mod_subsection', 'itemid' => $instance->id], '*', MUST_EXIST);
            $out['delegated'][$def['key']] = ['id' => (int) $delegated->id, 'parentKey' => $sectionkey];
            foreach ($def['modules'] as $child) {
                matrix_create_module($generator, $course, (int) $delegated->section, $def['key'], $child, $out,
                    $users, $features);
            }
            break;
    }

    $out['modules'][$def['key']] = $info;
}

/**
 * The section name as Moodle reports it, as plain text.
 */
function matrix_section_name(stdClass $course, $section): string {
    return html_entity_decode(get_section_name($course, $section), ENT_QUOTES | ENT_HTML5, 'UTF-8');
}

/**
 * Sets a timestamp column to the pinned date if the table and column exist in this version.
 */
function matrix_pin_time(string $table, array $fields): void {
    global $DB;
    $manager = $DB->get_manager();
    if (!$manager->table_exists($table)) {
        return;
    }
    foreach ($fields as $field) {
        if ($manager->field_exists($table, $field)) {
            $DB->set_field_select($table, $field, MATRIX_PAST, "{$field} > 0");
        }
    }
}

// ---------------------------------------------------------------------------------------

$content = json_decode(file_get_contents(__DIR__ . '/content.json'), true);
if (!$content) {
    cli_error('content.json could not be read');
}

\core\session\manager::set_user(get_admin());
$generator = new testing_data_generator();

// Dates are rendered in one fixed time zone for everybody.
set_config('timezone', 'UTC');
set_config('forcetimezone', 'UTC');
// Without messaging Moodle does not print the message drawer, which is half of a small page.
set_config('messaging', 0);

$features = [
    'subsection' => core_component::get_plugin_directory('mod', 'subsection') !== null,
];
if ($features['subsection']) {
    // Subsections ship disabled in the first release that has them.
    $DB->set_field('modules', 'visible', 1, ['name' => 'subsection']);
}

// The calendar block prints the current month and marks today, so a dashboard with it
// would differ from one day to the next. It is removed before any user gets a dashboard.
foreach ($DB->get_records('block_instances', ['blockname' => 'calendar_month']) as $instance) {
    blocks_delete_instance($instance);
}

$users = [];
foreach ($content['users'] as $role => $def) {
    $users[$role] = $generator->create_user([
        'username' => $def['username'],
        'password' => $def['password'],
        'firstname' => $def['firstname'],
        'lastname' => $def['lastname'],
        'email' => $def['email'],
        'auth' => 'manual',
        'lang' => 'en',
        'timezone' => '99',
        'city' => '',
        'country' => '',
    ]);
}

$category = $generator->create_category(['name' => $content['category']]);

$manifest = [
    'moodle' => [
        'release' => $CFG->release,
        'version' => (string) $CFG->version,
        'branch' => (string) $CFG->branch,
    ],
    'features' => $features,
    'users' => [
        'student' => ['id' => (int) $users['student']->id],
        'teacher' => ['id' => (int) $users['teacher']->id],
    ],
    'courses' => [],
];

foreach ($content['courses'] as $coursedef) {
    $record = [
        'fullname' => $coursedef['fullname'],
        'shortname' => $coursedef['shortname'],
        'category' => $category->id,
        'format' => $coursedef['format'],
        'numsections' => count($content['sections']) - 1,
        'startdate' => MATRIX_COURSE_START,
        'enddate' => 0,
        'newsitems' => 0,
        'coursedisplay' => $coursedef['layout'] === 'paged' ? 1 : 0,
        'summary' => '',
    ];
    if ($coursedef['format'] === 'weeks') {
        $record['automaticenddate'] = 0;
    }
    $course = $generator->create_course($record);
    $coursecontext = context_course::instance($course->id);

    $generator->enrol_user($users['student']->id, $course->id, 'student');
    $generator->enrol_user($users['teacher']->id, $course->id, 'editingteacher');

    $out = ['modules' => [], 'files' => [], 'delegated' => []];

    foreach ($content['sections'] as $num => $sectiondef) {
        foreach ($sectiondef['modules'] as $moduledef) {
            matrix_create_module($generator, $course, $num, $sectiondef['key'], $moduledef, $out, $users, $features);
        }
    }

    // Names, summaries and visibility come last: hiding a section also hides what is in it.
    foreach ($content['sections'] as $num => $sectiondef) {
        $section = $DB->get_record('course_sections', ['course' => $course->id, 'section' => $num], '*', MUST_EXIST);
        $data = [];
        if (isset($sectiondef['name'])) {
            $data['name'] = $sectiondef['name'];
        }
        if (isset($sectiondef['summary'])) {
            $data['summary'] = $sectiondef['summary'];
            $data['summaryformat'] = FORMAT_HTML;
            matrix_store_files($coursecontext->id, 'course', 'section', $section->id, $sectiondef['summaryFiles']);
            foreach ($sectiondef['summaryFiles'] as $file) {
                $out['files'][$file['key']] = [
                    'name' => $file['name'],
                    'url' => matrix_file_url($coursecontext->id, 'course', 'section', $section->id, $file),
                ];
            }
        }
        if (isset($sectiondef['visible']) && !$sectiondef['visible']) {
            $data['visible'] = 0;
        }
        if ($data) {
            course_update_section($course, $section, $data);
        }
    }

    rebuild_course_cache($course->id, true);
    $course = get_course($course->id);
    $modinfo = get_fast_modinfo($course);

    // Section names as Moodle itself reports them, including the defaults of each format.
    $sections = [];
    foreach ($content['sections'] as $num => $sectiondef) {
        $section = $modinfo->get_section_info($num);
        $sections[] = [
            'key' => $sectiondef['key'],
            'num' => $num,
            'id' => (int) $section->id,
            'name' => matrix_section_name($course, $section),
        ];
    }
    foreach ($out['delegated'] as $key => $delegated) {
        $section = $DB->get_record('course_sections', ['id' => $delegated['id']], '*', MUST_EXIST);
        $sections[] = [
            'key' => $key,
            'num' => (int) $section->section,
            'id' => (int) $section->id,
            'name' => matrix_section_name($course, $modinfo->get_section_info($section->section)),
            'parentKey' => $delegated['parentKey'],
        ];
    }

    $manifest['courses'][$coursedef['key']] = [
        'id' => (int) $course->id,
        'contextId' => (int) $coursecontext->id,
        'sections' => $sections,
        'modules' => $out['modules'],
        'files' => $out['files'],
    ];
}

// Pin the dates Moodle shows on the captured pages.
matrix_pin_time('files', ['timecreated', 'timemodified']);
matrix_pin_time('course', ['timecreated', 'timemodified']);
matrix_pin_time('course_sections', ['timemodified']);
matrix_pin_time('course_modules', ['added']);
matrix_pin_time('user', ['timecreated', 'timemodified']);
matrix_pin_time('user_enrolments', ['timecreated', 'timemodified', 'timestart']);
matrix_pin_time('assign', ['timemodified']);
matrix_pin_time('assign_submission', ['timecreated', 'timemodified']);
matrix_pin_time('assignsubmission_onlinetext', ['timecreated', 'timemodified']);
matrix_pin_time('book', ['timecreated', 'timemodified']);
matrix_pin_time('book_chapters', ['timecreated', 'timemodified']);
foreach (['resource', 'folder', 'page', 'url', 'label', 'forum', 'quiz', 'choice', 'glossary', 'lesson',
        'feedback', 'wiki', 'workshop', 'data', 'subsection'] as $table) {
    matrix_pin_time($table, ['timecreated', 'timemodified']);
}

purge_all_caches();

echo "MATRIX_MANIFEST_BEGIN\n";
echo json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
echo "\nMATRIX_MANIFEST_END\n";

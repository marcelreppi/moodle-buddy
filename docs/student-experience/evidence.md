# What the code and student pages support

[Back to the designs](README.md)

I read selected workflows in three pinned Moodle releases and compared them with Moodle Buddy's existing synthetic captures. The tagged releases and the captured builds are different samples. The findings below describe those samples. They do not establish demand, compatibility with every theme or how a university configures its site.

## Findings by workflow

### Recovering a batch

The current [course handler](../../extension/src/content-scripts/shared.ts) sends the download command and immediately updates stored resources for the selection. The [dashboard handler](../../extension/src/content-scripts/dashboardPage.ts) follows the same pattern for new resources and whole courses. [Tracking](../../extension/src/tracking/tracking.ts) computes newness by checking previously seen URLs. This means a failed item can stop looking new before the browser finishes. Reproduce this in a test course before changing behaviour.

[DownloadFailures](../../extension/src/popup/components/DownloadFailures.vue) already explains failures and expired logins. The missing step is carrying an actionable selection across closing the popup. The [downloader](../../extension/src/background-scripts/downloader.ts) tracks a running file by URL and name, checks for wrong content on completion and unregisters a finished batch. Its queue delay and path fallback are useful but neither restores a failed selection later. [Extension storage](../../extension/src/types/extension.types.ts) has no durable per-file failure queue.

In [3.9](https://github.com/moodle/moodle/blob/v3.9.0/mod/resource/lib.php#L377), [4.5](https://github.com/moodle/moodle/blob/v4.5.0/mod/resource/lib.php#L380) and [5.2](https://github.com/moodle/moodle/blob/v5.2.0/public/mod/resource/lib.php#L384), the File plugin strips the revision component when serving a file. It helps with caching. A stored URL is a poor promise of exact historical bytes. Resolve the current resource and say what the student is getting.

### Returning to a chapter

The Book viewer reads an optional chapter ID. Without one it walks the chapter list from the beginning and selects the first visible chapter for an ordinary student. This is visible in [3.9](https://github.com/moodle/moodle/blob/v3.9.0/mod/book/view.php#L77-L106), [4.5](https://github.com/moodle/moodle/blob/v4.5.0/mod/book/view.php#L77-L115) and [5.2](https://github.com/moodle/moodle/blob/v5.2.0/public/mod/book/view.php#L77-L115). A saved chapter can later be hidden or removed.

The recently accessed items helper works with course modules in [3.9](https://github.com/moodle/moodle/blob/v3.9.0/blocks/recentlyaccesseditems/classes/helper.php#L70-L85) and [5.2](https://github.com/moodle/moodle/blob/v5.2.0/public/blocks/recentlyaccesseditems/classes/helper.php#L70-L85). Returning to a Book and returning to a chosen chapter are separate jobs. The proposed bookmark uses the ordinary query parameters in `/mod/book/view.php?id=42&chapterid=91` under the correct Moodle base path. The numbers are illustrative. Store identifiers from a verified view, never arbitrary query strings.

### Watching a visible restriction

[3.9 module info](https://github.com/moodle/moodle/blob/v3.9.0/lib/modinfolib.php#L798-L812) distinguishes availability information from what a user can access. The [4.5](https://github.com/moodle/moodle/blob/v4.5.0/course/format/templates/local/content/cm/availability.mustache) and [5.2](https://github.com/moodle/moodle/blob/v5.2.0/public/course/format/templates/local/content/cm/availability.mustache) templates render different kinds of availability information in the same outer container. A generic availability class alone is insufficient. Verify the restricted state and absence of an ordinary link in the main course row.

A section can have its own route with a section database ID in [4.5](https://github.com/moodle/moodle/blob/v4.5.0/course/section.php#L31-L60) and [5.2](https://github.com/moodle/moodle/blob/v5.2.0/public/course/section.php#L31-L60). Keep the observed section destination. Never substitute its display position for that ID. Moodle Buddy's [background scanner](../../extension/src/background-scripts/backgroundScanner.ts) fetches stored course links when triggered and enabled. A scan can end on login or time out. Its global timestamp cannot prove an individual section was observed.

A Choice can independently enforce opening and closing times in [3.9](https://github.com/moodle/moodle/blob/v3.9.0/mod/choice/view.php#L153-L165) and [5.2](https://github.com/moodle/moodle/blob/v5.2.0/public/mod/choice/view.php#L146-L160). The [5.2 renderer](https://github.com/moodle/moodle/blob/v5.2.0/public/mod/choice/renderer.php#L58-L94) also handles full options. This is why the sketch promises only that a link appeared.

### Distinguishing an upload from a submission

The submit-button decision in [3.9](https://github.com/moodle/moodle/blob/v3.9.0/mod/assign/locallib.php#L5444-L5482), [4.5](https://github.com/moodle/moodle/blob/v4.5.0/mod/assign/locallib.php#L5583-L5620) and [5.2](https://github.com/moodle/moodle/blob/v5.2.0/public/mod/assign/locallib.php#L5950-L5985) considers permission, submission state, team conditions and draft settings. [Open submissions](https://github.com/moodle/moodle/blob/v5.2.0/public/mod/assign/locallib.php#L5704-L5705) are another condition. Replicating the server decision from the presence of a file would be unreliable.

The status renderer moved from [3.9 renderer.php](https://github.com/moodle/moodle/blob/v3.9.0/mod/assign/renderer.php#L725-L764) to [4.5 classes/output](https://github.com/moodle/moodle/blob/v4.5.0/mod/assign/classes/output/renderer.php#L701-L746) and [5.2 classes/output](https://github.com/moodle/moodle/blob/v5.2.0/public/mod/assign/classes/output/renderer.php#L712-L752). Team and individual submissions can use the same status classes. An individual may already have confirmed while the team is still waiting. Avoid generic draft detection across the document.

Moodle already has a [course Activities overview](https://docs.moodle.org/501/en/Activities_overview). Its [5.2 assignment implementation](https://github.com/moodle/moodle/blob/v5.2.0/public/mod/assign/classes/courseformat/overview.php#L161-L188) includes submission status for students. An extra course-wide status table would duplicate some of that work. The proposed hint addresses the moment before leaving a specific assignment.

### Keeping a thread for later

The forum mark-posts handlers in [3.9](https://github.com/moodle/moodle/blob/v3.9.0/mod/forum/markposts.php#L58-L95) and [5.2](https://github.com/moodle/moodle/blob/v5.2.0/public/mod/forum/markposts.php#L58-L95) change server-side read state. A private pin needs only the canonical discussion link. Keep it independent of actions that mark posts or subscribe the student.

## What I checked in the repository

The [compatibility matrix](../moodle-compatibility.md) documents the builds and seeded content. I inspected the [HTML fixtures](../../extension/test/moodle-matrix/fixtures) with the extension's Cheerio dependency, counting each available version and theme pair once per page type. There were 26 pairs across 14 version directories including development. These are repeated captures of the same synthetic course, not independent student reports.

| Observation | Result | Design consequence |
| --- | --- | --- |
| Topics page with the seeded locked row, availability info and no Page activity link in that row | 26 of 26 | A visible row can identify a watch before there is a destination. |
| Weeks page with the locked row and availability info | 26 of 26 | Try both layouts in the first experiment. |
| Paged course overview with that locked row | 0 of 26 | Absence cannot end a watch. |
| Book view link on topics and weeks pages | 52 of 52 | The module is discoverable. Chapter-level saving still needs Book-view captures. |
| Assignment page containing both a submitted status and a link named essay-draft.pdf | 26 of 26 | Ignore filenames when deciding submission state. |
| Notification popover with seeded user ID 3 | 328 of 328 HTML files | A candidate identity signal on these themes. Test disabled notifications, missing headers and account changes before storing data. |

To reproduce the row check, find the seeded “Locked page” in an element with class `instancename`, take its closest ancestor whose ID begins with `module-`, and inspect descendants for `.availabilityinfo` and links containing `/mod/page/view.php`. For assignments check `.submissionstatustable .submissionstatussubmitted` and a link containing `essay-draft.pdf`. The user check counted the exact attribute pair `id="nav-notification-popover-container" data-userid="3"`. These names and IDs are test probes only. Never hard-code them as production detection rules.

**Still unproven.** No real before-and-after unlock, genuine draft, group submission, failed network transfer or live Book navigation was exercised in this research. The sketches simulate these states. Validate each against a seeded installation before adding it to the extension. The [page detector](../../extension/src/content-scripts/detector.ts) recognises broad activity pages, so each feature also needs a narrower view check.

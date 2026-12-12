/**
 * Assertions of the version matrix that the parser currently does not satisfy.
 *
 * The suite marks each of them as an expected failure (`it.fails`), so it stays green while
 * the problem is documented, and turns red as soon as an entry no longer applies: either the
 * parser was fixed (remove the entry) or the entry was too broad (narrow it).
 */

export type Check =
  | "page type"
  | "course name"
  | "course shortcut"
  | "files"
  | "folders"
  | "url resources"
  | "embedded files"
  | "images"
  | "activities"
  | "hidden content"
  | "sections"
  | "course overview"
  | "folder download"

export interface PageContext {
  /** Version id from versions.json, e.g. "4.5" or "main". */
  version: string
  theme: string
  /** Fixture name (see scripts/moodle-matrix/lib/capture.mjs). */
  page: string
}

export interface KnownIssue {
  id: string
  summary: string
  /** Where the issue shows. */
  applies: (context: PageContext) => boolean
  checks: Check[]
  /** What the markup looks like there and why the parser trips over it. */
  markup: string
  /** The likely fix. */
  fix: string
}

/** Version as a number that can be compared: "4.5" -> 405, "3.11" -> 311, "main" -> Infinity. */
export function versionNumber(version: string): number {
  const match = version.match(/^(\d+)\.(\d+)$/)
  return match ? Number(match[1]) * 100 + Number(match[2]) : Infinity
}

const isCoursePage = (page: string) => /^course-(topics|weeks)$/.test(page)

export const knownIssues: KnownIssue[] = [
  {
    id: "url-website-as-file",
    summary: "URL resources that point to a website are listed as downloadable files",
    // Moodle 4.0 and newer, both themes.
    applies: ({ version, page }) =>
      versionNumber(version) >= 400 && (isCoursePage(page) || page === "section-paged-folders"),
    checks: ["url resources"],
    markup:
      "MoodlePage.addURLNode tells a link to a website from a link to a file by the name of " +
      'the activity icon: "icon" means website. Since Moodle 4.0 the URL module icon is ' +
      '".../theme/image.php/boost/url/<rev>/monologo?filtericon=1", so the last path segment is ' +
      'never "icon" and every URL resource counts as a file. A URL that points to a PDF still ' +
      'gets ".../core/<rev>/f/pdf?filtericon=1".',
    fix:
      'Treat the icon as a file icon only when its path contains "/f/" (the file type icons), ' +
      'instead of comparing the last segment with "icon".',
  },
  {
    id: "inline-folder-files-twice",
    summary: "Files of a folder shown inline on the course page are listed twice",
    // Every version, both themes.
    applies: ({ page }) => isCoursePage(page) || page === "section-paged-folders",
    checks: ["embedded files"],
    markup:
      "An inline folder is added as one folder resource that downloads as an archive " +
      "(download_folder.php). Its file tree is still part of the course page, so the sweep for " +
      "pluginfile.php links at the end of MoodlePage.detectResourcesAndActivities adds every " +
      'file again ("/pluginfile.php/<ctx>/mod_folder/content/<rev>/...?forcedownload=1"), ' +
      "without partOfFolder.",
    fix:
      "Skip pluginfile links inside a folder module (li.modtype_folder) in the final sweep " +
      "when that folder was already added as an archive.",
  },
  {
    id: "subsection-as-activity",
    summary: "A subsection is listed as an activity with the link of an activity inside it",
    // Moodle 4.5 and newer (subsections), both themes.
    applies: ({ version, page }) =>
      versionNumber(version) >= 405 && (isCoursePage(page) || page === "section-topics-nested"),
    checks: ["activities"],
    markup:
      'A subsection is rendered as <li id="module-N" class="activity subsection ' +
      'modtype_subsection"> that contains the <li id="module-..."> elements of its own ' +
      "activities. MoodlePage treats it as an activity and takes the first /mod/ link and the " +
      "first .instancename inside it, which belong to nested activities. The nested activities " +
      "are found on their own as well.",
    fix: "Skip li.modtype_subsection in the module loop; its children are separate modules.",
  },
  {
    id: "section-page-section-name",
    summary: "On a page that shows one section, items report the course name as their section",
    // Every version, both themes. On course/section.php in Classic the check passes by
    // accident when the page holds a single section: the course name is itself read wrongly
    // there (see breadcrumb-first-item) and happens to be the section title.
    applies: ({ version, theme, page }) => {
      const singleSection =
        page === "section-topics-subsection" ||
        (page === "section-topics-nested" && versionNumber(version) < 405)
      const classicReadsSectionTitle = theme === "classic" && versionNumber(version) < 503
      return page.startsWith("section-") && !(classicReadsSectionTitle && singleSection)
    },
    checks: ["sections"],
    markup:
      "SectionPage.getSectionName returns this.name, which is the course name read from the " +
      "breadcrumb, for every resource and activity. The section title is on the page: as the " +
      "active breadcrumb item, and since Moodle 4.4 as the page heading of course/section.php. " +
      "Before Moodle 4.0 the general section is shown above the selected one, as the first " +
      "li[id^='section-'], so SectionPage.getSectionIndex also returns 0 for every item.",
    fix:
      "Return the section title for items on a section page, or let SectionPage use the " +
      "default lookup of MoodlePage, which finds the enclosing [id^='section-'] element.",
  },
  {
    id: "breadcrumb-first-item",
    summary: "Course name and short name are read from the first breadcrumb item",
    // Classic up to 5.2 and Boost before 4.0: activity pages. Classic up to 5.2:
    // course/section.php pages.
    applies: ({ version, theme, page }) => {
      const fullTrail =
        (theme === "classic" && versionNumber(version) < 503) || versionNumber(version) < 400
      const classicSectionPage =
        theme === "classic" && versionNumber(version) < 503 && page.startsWith("section-topics-")
      return (fullTrail && /^activity-(assign|page)$/.test(page)) || classicSectionPage
    },
    checks: ["course name", "course shortcut"],
    markup:
      'Classic up to 5.2, and Boost before 4.0, print the full trail "Dashboard / My courses / ' +
      '<short name> / <section> / <activity>". parseCourseNameFromNavBar and ' +
      'parseCourseShortcutFromNavBar take the first item, which is "Dashboard" and has no ' +
      'title: the short name becomes "Dashboard" and the course name "Unknown Course" (on ' +
      "course/section.php it falls back to the page heading, which is the section title). " +
      "Boost since 4.0 and Classic since 5.3 start the trail at the course.",
    fix:
      "Take the breadcrumb item that links to /course/view.php?id= instead of the first one: " +
      "its title is the course name, its text the short name.",
  },
  {
    id: "section-label-double-escaped",
    summary: 'A section named "Files & Documents" is reported as "Files &amp; Documents"',
    // Moodle 3.x, course page of a course with one section per page, both themes.
    applies: ({ version, page }) => versionNumber(version) < 400 && page === "course-paged",
    checks: ["sections"],
    markup:
      "On the course page of a one-section-per-page course, Moodle 3.x escapes the section " +
      'name twice in the label of the collapsed sections: <li id="section-1" ' +
      'aria-label="Files &amp;amp; Documents">. parseSectionName prefers aria-label and so ' +
      'returns "Files &amp; Documents". The heading inside the element is escaped correctly.',
    fix:
      "Prefer the section heading (.sectionname, .section-title) over aria-label, or decode " +
      "entities left in the label.",
  },
]

export function findKnownIssue(context: PageContext, check: Check): KnownIssue | undefined {
  return knownIssues.find((issue) => issue.checks.includes(check) && issue.applies(context))
}

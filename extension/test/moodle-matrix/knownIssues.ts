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
]

export function findKnownIssue(context: PageContext, check: Check): KnownIssue | undefined {
  return knownIssues.find((issue) => issue.checks.includes(check) && issue.applies(context))
}

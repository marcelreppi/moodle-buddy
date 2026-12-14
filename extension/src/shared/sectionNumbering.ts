import type { ExtensionOptions } from "types"

// COURSE is the numbering up to version 1.59: the position of the section among the sections of
// the course page that have content. MOODLE is the number Moodle gives the section.
export const SECTION_NUMBERING = {
  COURSE: "COURSE",
  MOODLE: "MOODLE",
} as const

export type SectionNumbering = (typeof SECTION_NUMBERING)[keyof typeof SECTION_NUMBERING]

type SectionIndexOptions = Pick<
  ExtensionOptions,
  "prependSectionIndexToFileName" | "prependSectionIndexToFolderName"
>

// Moodle numbers the general section 0, the names of downloads start at 1
const SECTION_INDEX_OF_GENERAL_SECTION = 1

export function getSectionIndexOfMoodleNumber(moodleNumber: number): number {
  return moodleNumber + SECTION_INDEX_OF_GENERAL_SECTION
}

export function usesSectionIndex(options: SectionIndexOptions | undefined): boolean {
  return Boolean(options?.prependSectionIndexToFileName || options?.prependSectionIndexToFolderName)
}

export function getInitialSectionNumbering(
  options: SectionIndexOptions | undefined
): SectionNumbering {
  if (usesSectionIndex(options)) {
    return SECTION_NUMBERING.COURSE
  }
  return SECTION_NUMBERING.MOODLE
}

export function resolveSectionNumbering(
  storedNumbering: SectionNumbering | undefined,
  options: SectionIndexOptions | undefined
): SectionNumbering {
  return storedNumbering ?? getInitialSectionNumbering(options)
}

// The numbering of version 1.59 only stays while section numbers are in use. Turning them off
// and on again gives the numbering of Moodle.
export function getSectionNumberingAfterOptionsChange(
  currentNumbering: SectionNumbering | undefined,
  options: SectionIndexOptions | undefined
): SectionNumbering {
  if (!usesSectionIndex(options)) {
    return SECTION_NUMBERING.MOODLE
  }
  return currentNumbering ?? SECTION_NUMBERING.MOODLE
}

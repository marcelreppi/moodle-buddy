import { ExtensionOptions, SectionNumbering } from "types"

type SectionIndexOptions = Pick<
  ExtensionOptions,
  "prependSectionIndexToFileName" | "prependSectionIndexToFolderName"
>

/** Tells whether section numbers end up in the names of downloaded files or folders. */
export function usesSectionIndex(options: SectionIndexOptions | undefined): boolean {
  return Boolean(options?.prependSectionIndexToFileName || options?.prependSectionIndexToFolderName)
}

/**
 * The numbering to use when none is stored yet.
 *
 * Up to version 1.59 a section was numbered by its position among the sections of the course
 * page in which something was found. Whoever has section numbers in the names of their
 * downloads keeps that numbering, so that new downloads fit to the old ones. Everybody else
 * gets the number Moodle gives the section, counted from 1.
 */
export function initialSectionNumbering(
  options: SectionIndexOptions | undefined
): SectionNumbering {
  return usesSectionIndex(options) ? "course" : "moodle"
}

/** The numbering in effect: the stored one, or the initial one where nothing is stored. */
export function resolveSectionNumbering(
  stored: SectionNumbering | undefined,
  options: SectionIndexOptions | undefined
): SectionNumbering {
  return stored ?? initialSectionNumbering(options)
}

/**
 * The numbering after the options were changed. The old numbering is only kept as long as it
 * is in use: once no section number is put into a name any more, there are no names left to
 * stay compatible with.
 */
export function sectionNumberingAfterOptionsChange(
  current: SectionNumbering | undefined,
  options: SectionIndexOptions | undefined
): SectionNumbering {
  if (!usesSectionIndex(options)) return "moodle"
  return current ?? "moodle"
}

import { describe, expect, it } from "vitest"

import defaultExtensionOptions from "../defaultExtensionOptions"
import {
  SECTION_NUMBERING,
  getInitialSectionNumbering,
  resolveSectionNumbering,
  getSectionNumberingAfterOptionsChange,
  usesSectionIndex,
} from "../sectionNumbering"

const off = { ...defaultExtensionOptions }
const inFileNames = { ...defaultExtensionOptions, prependSectionIndexToFileName: true }
const inFolderNames = { ...defaultExtensionOptions, prependSectionIndexToFolderName: true }

describe("usesSectionIndex", () => {
  it("is true when either option puts section numbers into names", () => {
    expect(usesSectionIndex(off)).toBe(false)
    expect(usesSectionIndex(inFileNames)).toBe(true)
    expect(usesSectionIndex(inFolderNames)).toBe(true)
    expect(usesSectionIndex(undefined)).toBe(false)
  })
})

describe("getInitialSectionNumbering", () => {
  it("keeps the numbering of the course page for users who have section numbers in names", () => {
    expect(getInitialSectionNumbering(inFileNames)).toBe(SECTION_NUMBERING.COURSE)
    expect(getInitialSectionNumbering(inFolderNames)).toBe(SECTION_NUMBERING.COURSE)
  })

  it("uses the numbers of Moodle for everybody else", () => {
    expect(getInitialSectionNumbering(off)).toBe(SECTION_NUMBERING.MOODLE)
    expect(getInitialSectionNumbering(undefined)).toBe(SECTION_NUMBERING.MOODLE)
  })
})

describe("resolveSectionNumbering", () => {
  it("prefers what is stored over what the options suggest", () => {
    expect(resolveSectionNumbering(SECTION_NUMBERING.MOODLE, inFileNames)).toBe(
      SECTION_NUMBERING.MOODLE
    )
    expect(resolveSectionNumbering(SECTION_NUMBERING.COURSE, off)).toBe(SECTION_NUMBERING.COURSE)
  })

  it("falls back to the initial numbering when nothing is stored", () => {
    expect(resolveSectionNumbering(undefined, inFolderNames)).toBe(SECTION_NUMBERING.COURSE)
    expect(resolveSectionNumbering(undefined, off)).toBe(SECTION_NUMBERING.MOODLE)
  })
})

describe("getSectionNumberingAfterOptionsChange", () => {
  it("keeps the numbering while section numbers are still put into names", () => {
    expect(getSectionNumberingAfterOptionsChange(SECTION_NUMBERING.COURSE, inFileNames)).toBe(
      SECTION_NUMBERING.COURSE
    )
    expect(getSectionNumberingAfterOptionsChange(SECTION_NUMBERING.COURSE, inFolderNames)).toBe(
      SECTION_NUMBERING.COURSE
    )
    expect(getSectionNumberingAfterOptionsChange(SECTION_NUMBERING.MOODLE, inFileNames)).toBe(
      SECTION_NUMBERING.MOODLE
    )
  })

  it("leaves the numbering of the course page once no option uses section numbers", () => {
    expect(getSectionNumberingAfterOptionsChange(SECTION_NUMBERING.COURSE, off)).toBe(
      SECTION_NUMBERING.MOODLE
    )
  })

  it("does not return to the numbering of the course page when an option is turned on", () => {
    const afterTurningOff = getSectionNumberingAfterOptionsChange(SECTION_NUMBERING.COURSE, off)
    expect(getSectionNumberingAfterOptionsChange(afterTurningOff, inFileNames)).toBe(
      SECTION_NUMBERING.MOODLE
    )
  })

  it("uses the numbers of Moodle when nothing was stored", () => {
    expect(getSectionNumberingAfterOptionsChange(undefined, inFileNames)).toBe(
      SECTION_NUMBERING.MOODLE
    )
  })
})

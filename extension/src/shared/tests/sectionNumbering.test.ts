import { describe, expect, it } from "vitest"

import defaultExtensionOptions from "../defaultExtensionOptions"
import {
  initialSectionNumbering,
  resolveSectionNumbering,
  sectionNumberingAfterOptionsChange,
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

describe("initialSectionNumbering", () => {
  it("keeps the numbering of the course page for users who have section numbers in names", () => {
    expect(initialSectionNumbering(inFileNames)).toBe("course")
    expect(initialSectionNumbering(inFolderNames)).toBe("course")
  })

  it("uses the numbers of Moodle for everybody else", () => {
    expect(initialSectionNumbering(off)).toBe("moodle")
    expect(initialSectionNumbering(undefined)).toBe("moodle")
  })
})

describe("resolveSectionNumbering", () => {
  it("prefers what is stored over what the options suggest", () => {
    expect(resolveSectionNumbering("moodle", inFileNames)).toBe("moodle")
    expect(resolveSectionNumbering("course", off)).toBe("course")
  })

  it("falls back to the initial numbering when nothing is stored", () => {
    expect(resolveSectionNumbering(undefined, inFolderNames)).toBe("course")
    expect(resolveSectionNumbering(undefined, off)).toBe("moodle")
  })
})

describe("sectionNumberingAfterOptionsChange", () => {
  it("keeps the numbering while section numbers are still put into names", () => {
    expect(sectionNumberingAfterOptionsChange("course", inFileNames)).toBe("course")
    expect(sectionNumberingAfterOptionsChange("course", inFolderNames)).toBe("course")
    expect(sectionNumberingAfterOptionsChange("moodle", inFileNames)).toBe("moodle")
  })

  it("leaves the numbering of the course page once no option uses section numbers", () => {
    expect(sectionNumberingAfterOptionsChange("course", off)).toBe("moodle")
  })

  it("does not return to the numbering of the course page when an option is turned on", () => {
    const afterTurningOff = sectionNumberingAfterOptionsChange("course", off)
    expect(sectionNumberingAfterOptionsChange(afterTurningOff, inFileNames)).toBe("moodle")
  })

  it("uses the numbers of Moodle when nothing was stored", () => {
    expect(sectionNumberingAfterOptionsChange(undefined, inFileNames)).toBe("moodle")
  })
})

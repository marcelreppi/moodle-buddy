import { describe, expect, it } from "vitest"

import {
  FILE_TYPES,
  FileType,
  getFileTypeOfFileName,
  getFileTypeOfMoodleIcon,
  getSearchTermsOfFileType,
} from "@shared/fileTypes"

const ALL_FILE_TYPES = Object.keys(FILE_TYPES) as FileType[]

describe("getFileTypeOfMoodleIcon", () => {
  it.each([
    ["pdf", "PDF"],
    ["document", "DOCUMENT"],
    ["writer", "DOCUMENT"],
    ["powerpoint", "PRESENTATION"],
    ["impress", "PRESENTATION"],
    ["spreadsheet", "SPREADSHEET"],
    ["calc", "SPREADSHEET"],
    ["archive", "ARCHIVE"],
    ["video", "VIDEO"],
    ["mpeg", "VIDEO"],
    ["avi", "VIDEO"],
    ["audio", "AUDIO"],
    ["mp3", "AUDIO"],
    ["image", "IMAGE"],
    ["jpeg", "IMAGE"],
    ["png", "IMAGE"],
    ["gif", "IMAGE"],
    ["text", "TEXT"],
    ["markup", "MARKUP"],
    ["html", "MARKUP"],
    ["sourcecode", "SOURCE_CODE"],
    ["json", "SOURCE_CODE"],
    ["database", "DATABASE"],
    ["base", "DATABASE"],
    ["psd", "IMAGE"],
    ["eps", "IMAGE"],
    ["epub", "EBOOK"],
  ])("maps the icon %s to %s", (icon, fileType) => {
    expect(getFileTypeOfMoodleIcon(icon)).toBe(fileType)
  })

  it("ignores the size and style that Moodle appends to an icon name", () => {
    expect(getFileTypeOfMoodleIcon("pdf-24")).toBe("PDF")
    expect(getFileTypeOfMoodleIcon("pdf-128")).toBe("PDF")
    expect(getFileTypeOfMoodleIcon("mpeg-monologo")).toBe("VIDEO")
    expect(getFileTypeOfMoodleIcon("PDF-24")).toBe("PDF")
  })

  it.each([
    "unknown",
    "unknown-24",
    "folder",
    "folder-24",
    "monologo",
    "icon",
    "math",
    "flash",
    "word",
    "",
  ])("has no type for the icon %j", (icon) => {
    expect(getFileTypeOfMoodleIcon(icon)).toBeUndefined()
  })
})

describe("getFileTypeOfFileName", () => {
  it.each([
    ["field-guide.pdf", "PDF"],
    ["Reading list.DOCX", "DOCUMENT"],
    ["slides.v2.pptx", "PRESENTATION"],
    ["dataset.csv", "SPREADSHEET"],
    ["source-code.zip", "ARCHIVE"],
    ["backup.tar.gz", "ARCHIVE"],
    ["reef-dive.mp4", "VIDEO"],
    ["lecture-audio.mp3", "AUDIO"],
    ["campus-map.png ", "IMAGE"],
    ["notes.txt", "TEXT"],
    ["page.html", "MARKUP"],
    ["script.py", "SOURCE_CODE"],
    ["book.epub", "EBOOK"],
  ])("reads the type of %s", (fileName, fileType) => {
    expect(getFileTypeOfFileName(fileName)).toBe(fileType)
  })

  it.each([
    "Lecture notes",
    "Exercise 1.2",
    "Prof. Smith",
    "v1.0 final",
    "stream.ts",
    "pdf",
    ".",
    "Notes.",
    "",
  ])("has no type for %j", (fileName) => {
    expect(getFileTypeOfFileName(fileName)).toBeUndefined()
  })
})

describe("getSearchTermsOfFileType", () => {
  it("offers the type, its icons, its extensions and its other names", () => {
    expect(getSearchTermsOfFileType("SPREADSHEET")).toEqual(
      expect.arrayContaining(["spreadsheet", "calc", "xlsx", "ods", "csv", "excel"])
    )
    expect(getSearchTermsOfFileType("SOURCE_CODE")).toContain("source code")
  })

  it("has lower case terms only, because the search compares them without case", () => {
    for (const fileType of ALL_FILE_TYPES) {
      for (const searchTerm of getSearchTermsOfFileType(fileType)) {
        expect(searchTerm).toBe(searchTerm.toLowerCase())
      }
    }
  })

  it("does not offer one extension or icon for two types", () => {
    const fileTypesByTerm = new Map<string, FileType[]>()
    for (const fileType of ALL_FILE_TYPES) {
      for (const searchTerm of new Set(getSearchTermsOfFileType(fileType))) {
        fileTypesByTerm.set(searchTerm, [...(fileTypesByTerm.get(searchTerm) ?? []), fileType])
      }
    }

    const ambiguousTerms = [...fileTypesByTerm].filter(([, fileTypes]) => fileTypes.length > 1)
    expect(ambiguousTerms).toEqual([])
  })
})

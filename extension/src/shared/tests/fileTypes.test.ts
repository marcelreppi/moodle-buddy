import { describe, expect, it } from "vitest"

import {
  FILE_TYPES,
  type FileType,
  getFileTypeOfFileName,
  getFileTypeOfMoodleIcon,
  getLabelOfFileType,
  getSearchTermsOfFileType,
} from "@shared/fileTypes"

const ALL_FILE_TYPES = Object.values(FILE_TYPES)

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
  it("offers the name of the type, its other names and its extensions", () => {
    expect(getSearchTermsOfFileType("SPREADSHEET")).toEqual(
      expect.arrayContaining(["spreadsheet", "excel", "xlsx", "ods", "csv"])
    )
    expect(getSearchTermsOfFileType("SOURCE_CODE")).toContain("sourcecode")
  })

  it("has no term with a space or a comma, because they separate the parts of a search", () => {
    for (const fileType of ALL_FILE_TYPES) {
      for (const searchTerm of getSearchTermsOfFileType(fileType)) {
        expect(searchTerm).toMatch(/^[a-z0-9]+$/)
      }
    }
  })

  it("has lower case terms only, because the search compares them in lower case", () => {
    for (const fileType of ALL_FILE_TYPES) {
      for (const searchTerm of getSearchTermsOfFileType(fileType)) {
        expect(searchTerm).toBe(searchTerm.toLowerCase())
      }
    }
  })

  it("does not offer one term for two types", () => {
    const fileTypesByTerm = new Map<string, FileType[]>()
    for (const fileType of ALL_FILE_TYPES) {
      for (const searchTerm of getSearchTermsOfFileType(fileType)) {
        fileTypesByTerm.set(searchTerm, [...(fileTypesByTerm.get(searchTerm) ?? []), fileType])
      }
    }

    const ambiguousTerms = [...fileTypesByTerm].filter(([, fileTypes]) => fileTypes.length > 1)
    expect(ambiguousTerms).toEqual([])
  })

  it("has a label for every type", () => {
    expect(ALL_FILE_TYPES.map(getLabelOfFileType)).toEqual([
      "PDF",
      "Document",
      "Presentation",
      "Spreadsheet",
      "Archive",
      "Video",
      "Audio",
      "Image",
      "Text",
      "Markup",
      "Source code",
      "Database",
      "E-book",
    ])
  })
})

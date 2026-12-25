import { describe, expect, it } from "vitest"

import type { FileType } from "@shared/fileTypes"
import { getResourceMatcher } from "@shared/resourceSearch"

function matchesSearch(name: string, searchText: string, fileType?: FileType) {
  return getResourceMatcher(searchText)({ name, fileType })
}

describe("matchesSearch", () => {
  it("finds the search text regardless of case", () => {
    expect(matchesSearch("Lecture 3 - Sorting.pdf", "sorting")).toBe(true)
    expect(matchesSearch("Lecture 3 - Sorting.pdf", "graphs")).toBe(false)
  })

  describe("file type", () => {
    it("finds a file without an extension by the name of its type", () => {
      expect(matchesSearch("Notes", "pdf", "PDF")).toBe(true)
      expect(matchesSearch("Notes", "PDF", "PDF")).toBe(true)
      expect(matchesSearch("Notes", " pdf ", "PDF")).toBe(true)
      expect(matchesSearch("Grades", "spreadsheet", "SPREADSHEET")).toBe(true)
      expect(matchesSearch("Listing", "source code", "SOURCE_CODE")).toBe(true)
    })

    it("finds a file by the extensions and programs of its type", () => {
      expect(matchesSearch("Grades", "xlsx", "SPREADSHEET")).toBe(true)
      expect(matchesSearch("Grades", "excel", "SPREADSHEET")).toBe(true)
      expect(matchesSearch("Slides", "ppt", "PRESENTATION")).toBe(true)
      expect(matchesSearch("Slides", "powerpoint", "PRESENTATION")).toBe(true)
      expect(matchesSearch("Essay", "word", "DOCUMENT")).toBe(true)
      expect(matchesSearch("Essay", "docx", "DOCUMENT")).toBe(true)
      expect(matchesSearch("Recording", "mp4", "VIDEO")).toBe(true)
      expect(matchesSearch("Sources", "zip", "ARCHIVE")).toBe(true)
    })

    it("accepts the ways to write an extension", () => {
      expect(matchesSearch("Notes", ".pdf", "PDF")).toBe(true)
      expect(matchesSearch("Notes", "*.pdf", "PDF")).toBe(true)
    })

    it("supports regular expressions for types", () => {
      expect(matchesSearch("Notes", "pdf|pptx", "PDF")).toBe(true)
      expect(matchesSearch("Slides", "pdf|pptx", "PRESENTATION")).toBe(true)
      expect(matchesSearch("Grades", "pdf|pptx", "SPREADSHEET")).toBe(false)
      expect(matchesSearch("Slides", "pptx?", "PRESENTATION")).toBe(true)
    })

    it("only matches a type as a whole word", () => {
      expect(matchesSearch("Notes", "p", "PDF")).toBe(false)
      expect(matchesSearch("Notes", "pd", "PDF")).toBe(false)
      expect(matchesSearch("Notes", "^p", "PDF")).toBe(false)
      expect(matchesSearch("Notes", "pdfs", "PDF")).toBe(false)
    })

    it("does not match another type or a resource without a type", () => {
      expect(matchesSearch("Notes", "pdf")).toBe(false)
      expect(matchesSearch("Notes", "pdf", "DOCUMENT")).toBe(false)
      expect(matchesSearch("Notes", "xlsx", "PDF")).toBe(false)
    })

    it("still finds a file by its name", () => {
      expect(matchesSearch("Notes", "^Notes$", "PDF")).toBe(true)
      expect(matchesSearch("Export as slides.pdf", "pdf", "PRESENTATION")).toBe(true)
      expect(matchesSearch("Export as slides.pdf", "pptx", "PRESENTATION")).toBe(true)
    })

    it("compares the plain text when it is not a valid regular expression", () => {
      expect(matchesSearch("Notes", "(pdf", "PDF")).toBe(false)
      expect(matchesSearch("Notes", "(", "PDF")).toBe(false)
      expect(matchesSearch("Notes", ".", "PDF")).toBe(true)
      expect(matchesSearch("Notes", "*.", "PDF")).toBe(false)
    })
  })

  it("supports regular expressions", () => {
    expect(matchesSearch("Lecture 3 - Sorting.pdf", "lecture \\d")).toBe(true)
    expect(matchesSearch("Exercise sheet.pdf", "^lecture|^slides")).toBe(false)
  })

  it("searches for the plain text when it is not a valid regular expression", () => {
    expect(matchesSearch("Slides (part 1).pdf", "(")).toBe(true)
    expect(matchesSearch("Slides (part 1).pdf", "(PART")).toBe(true)
    expect(matchesSearch("Slides part 1.pdf", "(")).toBe(false)
    expect(matchesSearch("Notes [draft].pdf", "[draft")).toBe(true)
    expect(matchesSearch("C++ basics.pdf", "c++")).toBe(true)
  })
})

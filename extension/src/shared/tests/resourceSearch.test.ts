import { describe, expect, it } from "vitest"

import type { FileType } from "@shared/fileTypes"
import { getResourceMatcher, hasUnknownFileTypeTerm } from "@shared/resourceSearch"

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
      expect(matchesSearch("Notes", "type:pdf", "PDF")).toBe(true)
      expect(matchesSearch("Notes", "TYPE:PDF", "PDF")).toBe(true)
      expect(matchesSearch("Notes", " type:pdf ", "PDF")).toBe(true)
      expect(matchesSearch("Grades", "type:spreadsheet", "SPREADSHEET")).toBe(true)
      expect(matchesSearch("Listing", "type:sourcecode", "SOURCE_CODE")).toBe(true)
    })

    it("finds a file by the extensions and programs of its type", () => {
      expect(matchesSearch("Grades", "type:xlsx", "SPREADSHEET")).toBe(true)
      expect(matchesSearch("Grades", "type:excel", "SPREADSHEET")).toBe(true)
      expect(matchesSearch("Slides", "type:ppt", "PRESENTATION")).toBe(true)
      expect(matchesSearch("Slides", "type:powerpoint", "PRESENTATION")).toBe(true)
      expect(matchesSearch("Essay", "type:word", "DOCUMENT")).toBe(true)
      expect(matchesSearch("Essay", "type:docx", "DOCUMENT")).toBe(true)
      expect(matchesSearch("Recording", "type:mp4", "VIDEO")).toBe(true)
      expect(matchesSearch("Sources", "type:zip", "ARCHIVE")).toBe(true)
    })

    it("accepts the ways to write an extension", () => {
      expect(matchesSearch("Notes", "type:.pdf", "PDF")).toBe(true)
      expect(matchesSearch("Notes", "type:*.pdf", "PDF")).toBe(true)
    })

    it("finds several types that are separated by a comma or typed one after the other", () => {
      expect(matchesSearch("Notes", "type:pdf,pptx", "PDF")).toBe(true)
      expect(matchesSearch("Slides", "type:pdf,pptx", "PRESENTATION")).toBe(true)
      expect(matchesSearch("Grades", "type:pdf,pptx", "SPREADSHEET")).toBe(false)
      expect(matchesSearch("Slides", "type:pdf type:pptx", "PRESENTATION")).toBe(true)
      expect(matchesSearch("Notes", "type:pdf,", "PDF")).toBe(true)
    })

    it("allows spaces after the prefix and around the commas", () => {
      expect(matchesSearch("Notes", "type: pdf", "PDF")).toBe(true)
      expect(matchesSearch("Grades", "type: pdf", "SPREADSHEET")).toBe(false)
      expect(matchesSearch("Notes", "type:pdf, pptx", "PDF")).toBe(true)
      expect(matchesSearch("Slides", "type:pdf , pptx", "PRESENTATION")).toBe(true)
      expect(matchesSearch("Grades", "type:pdf, pptx", "SPREADSHEET")).toBe(false)
      expect(matchesSearch("Lecture 1", "type:pdf, pptx lecture", "PDF")).toBe(true)
      expect(matchesSearch("Exercise 1", "type:pdf, pptx lecture", "PDF")).toBe(false)
      expect(matchesSearch("Lecture 1, part 2", "type:pdf lecture 1, part", "PDF")).toBe(true)
    })

    it("allows a comma between two type filters", () => {
      for (const search of [
        "type:pdf, type:image",
        "type:pdf, type: image",
        "type:pdf,type:image",
      ]) {
        expect(matchesSearch("Notes", search, "PDF")).toBe(true)
        expect(matchesSearch("Diagram", search, "IMAGE")).toBe(true)
        expect(matchesSearch("Grades", search, "SPREADSHEET")).toBe(false)
      }
    })

    it("only matches a whole type", () => {
      expect(matchesSearch("Notes", "type:p", "PDF")).toBe(false)
      expect(matchesSearch("Notes", "type:pd", "PDF")).toBe(false)
      expect(matchesSearch("Notes", "type:pdfs", "PDF")).toBe(false)
      expect(matchesSearch("Notes", "type:.*", "PDF")).toBe(false)
    })

    it("does not match another type or a resource without a type", () => {
      expect(matchesSearch("Notes", "type:pdf")).toBe(false)
      expect(matchesSearch("Notes", "type:pdf", "DOCUMENT")).toBe(false)
      expect(matchesSearch("Notes", "type:xlsx", "PDF")).toBe(false)
      expect(matchesSearch("Notes", "type:unknown", "PDF")).toBe(false)
    })

    it("needs the prefix, so that a search for a name finds the same files as before", () => {
      expect(matchesSearch("Notes", "pdf", "PDF")).toBe(false)
      expect(matchesSearch("Essay", "word", "DOCUMENT")).toBe(false)
      expect(matchesSearch("Word problems", "word", "PDF")).toBe(true)
      expect(matchesSearch("Export as slides.pdf", "pdf", "PRESENTATION")).toBe(true)
      expect(matchesSearch("Prototype: draft", "prototype:", "PDF")).toBe(true)
    })

    it("combines a type with a search for the name", () => {
      expect(matchesSearch("Lecture 1", "type:pdf lecture", "PDF")).toBe(true)
      expect(matchesSearch("Lecture 1", "lecture type:pdf", "PDF")).toBe(true)
      expect(matchesSearch("Lecture 1", "lecture type:pdf \\d", "PDF")).toBe(true)
      expect(matchesSearch("Exercise 1", "type:pdf lecture", "PDF")).toBe(false)
      expect(matchesSearch("Lecture 1", "type:pdf lecture", "VIDEO")).toBe(false)
      expect(matchesSearch("Slides (part 1)", "type:pdf (part", "PDF")).toBe(true)
    })

    it("lists everything while the type is still being typed", () => {
      expect(matchesSearch("Notes", "type:", "PDF")).toBe(true)
      expect(matchesSearch("Past exams", "type:")).toBe(true)
      expect(matchesSearch("Lecture 1", "lecture type:", "PDF")).toBe(true)
      expect(matchesSearch("Exercise 1", "lecture type:", "PDF")).toBe(false)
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

describe("hasUnknownFileTypeTerm", () => {
  it("is false when the search has no type filter or only known types", () => {
    expect(hasUnknownFileTypeTerm("")).toBe(false)
    expect(hasUnknownFileTypeTerm("lecture")).toBe(false)
    expect(hasUnknownFileTypeTerm("prototype: draft")).toBe(false)
    expect(hasUnknownFileTypeTerm("type:")).toBe(false)
    expect(hasUnknownFileTypeTerm("type:pdf")).toBe(false)
    expect(hasUnknownFileTypeTerm("TYPE:.PDF")).toBe(false)
    expect(hasUnknownFileTypeTerm("type:*.xlsx")).toBe(false)
    expect(hasUnknownFileTypeTerm("type:pdf, pptx lecture")).toBe(false)
    expect(hasUnknownFileTypeTerm("type:pdf, type:image")).toBe(false)
  })

  it("is true when any typed term is not a known file type", () => {
    expect(hasUnknownFileTypeTerm("type:foobar")).toBe(true)
    expect(hasUnknownFileTypeTerm("TYPE:XYZ")).toBe(true)
    expect(hasUnknownFileTypeTerm("type:pdf,foobar")).toBe(true)
    expect(hasUnknownFileTypeTerm("type:foobar lecture")).toBe(true)
    expect(hasUnknownFileTypeTerm("type:pdfs")).toBe(true)
  })
})

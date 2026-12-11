import { describe, expect, it } from "vitest"

import { matchesSearch } from "@shared/resourceHelpers"

describe("matchesSearch", () => {
  it("finds the search text regardless of case", () => {
    expect(matchesSearch("Lecture 3 - Sorting.pdf", "sorting")).toBe(true)
    expect(matchesSearch("Lecture 3 - Sorting.pdf", "graphs")).toBe(false)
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

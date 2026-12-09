import { describe, expect, it } from "vitest"

import { parsePageLink } from "@shared/parser"

describe("parsePageLink", () => {
  it("drops anchors and parameters that do not identify the page", () => {
    const base = "https://moodle.example.edu/course/view.php?id=42&section=3"

    expect(parsePageLink(`${base}#module-345`)).toBe(base)
    expect(parsePageLink(`${base}&notifyeditingon=1`)).toBe(base)
    expect(parsePageLink("https://moodle.example.edu/course/view.php?section=3&id=42")).toBe(base)
  })

  it("gives every visit to an activity the same link", () => {
    const base = "https://moodle.example.edu/mod/assign/view.php?id=7"

    expect(parsePageLink(base)).toBe(base)
    expect(parsePageLink(`${base}&action=view#intro`)).toBe(base)
  })

  it("keeps different sections apart", () => {
    expect(parsePageLink("https://moodle.example.edu/course/section.php?id=12")).not.toBe(
      parsePageLink("https://moodle.example.edu/course/section.php?id=13")
    )
    expect(parsePageLink("https://moodle.example.edu/course/view.php?id=42&sectionid=5")).toBe(
      "https://moodle.example.edu/course/view.php?id=42&sectionid=5"
    )
  })

  it("returns input that is not a URL unchanged", () => {
    expect(parsePageLink("not a url")).toBe("not a url")
  })
})

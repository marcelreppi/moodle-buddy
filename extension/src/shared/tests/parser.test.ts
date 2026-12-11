import { describe, expect, it } from "vitest"

import { isFileTypeIcon, parsePageLink } from "@shared/parser"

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

describe("isFileTypeIcon", () => {
  const image = "https://moodle.example.edu/theme/image.php"

  it("recognises the icons Moodle shows for file types", () => {
    expect(isFileTypeIcon(`${image}/boost/core/1700000000/f/pdf?filtericon=1`)).toBe(true)
    expect(isFileTypeIcon(`${image}/_s/classic/core/1700000000/f/powerpoint-24`)).toBe(true)
    expect(isFileTypeIcon(`${image}?theme=boost&component=core&rev=1&image=f%2Fvideo`)).toBe(true)
    expect(isFileTypeIcon(`${image}?theme=boost&component=core&image=f/archive&rev=1`)).toBe(true)
  })

  it("rejects activity icons and missing icons", () => {
    expect(isFileTypeIcon(`${image}/boost/url/1700000000/monologo?filtericon=1`)).toBe(false)
    expect(isFileTypeIcon(`${image}/boost/url/1700000000/icon`)).toBe(false)
    expect(isFileTypeIcon(`${image}?theme=boost&component=url&rev=1&image=monologo`)).toBe(false)
    expect(isFileTypeIcon(`${image}/boost/format_tiles/1700000000/play`)).toBe(false)
    expect(isFileTypeIcon("https://moodle.example.edu/pix/f/")).toBe(false)
    expect(isFileTypeIcon("")).toBe(false)
    expect(isFileTypeIcon(null)).toBe(false)
    expect(isFileTypeIcon(undefined)).toBe(false)
  })
})

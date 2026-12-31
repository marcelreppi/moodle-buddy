import { describe, expect, it } from "vitest"

import { getMoodleBaseURL, getURLRegex } from "@shared/regexHelpers"

describe("getMoodleBaseURL", () => {
  it("returns the address of the Moodle site for every kind of page", () => {
    const base = "https://moodle.example.edu"

    expect(getMoodleBaseURL(`${base}/my/`)).toBe(base)
    expect(getMoodleBaseURL(`${base}/my/courses.php`)).toBe(base)
    expect(getMoodleBaseURL(`${base}/login/index.php`)).toBe(base)
    expect(getMoodleBaseURL(`${base}/course/view.php?id=7`)).toBe(base)
    expect(getMoodleBaseURL(`${base}/mod/url/view.php?id=5`)).toBe(base)
    expect(getMoodleBaseURL(`${base}/pluginfile.php/12/mod_resource/content/1/notes.pdf`)).toBe(
      base
    )
  })

  it("keeps the folder Moodle is installed in", () => {
    const base = "https://www.example.edu/moodle"

    expect(getMoodleBaseURL(`${base}/my/`)).toBe(base)
    expect(getMoodleBaseURL(`${base}/course/view.php?id=7`)).toBe(base)
  })

  it("does not cut a host or folder that starts with my", () => {
    expect(getMoodleBaseURL("https://mymoodle.example.edu/mod/url/view.php?id=5")).toBe(
      "https://mymoodle.example.edu"
    )
    expect(getMoodleBaseURL("https://mymoodle.example.edu/course/view.php?id=7")).toBe(
      "https://mymoodle.example.edu"
    )
    expect(getMoodleBaseURL("https://mymoodle.example.edu/my/")).toBe(
      "https://mymoodle.example.edu"
    )
    expect(getMoodleBaseURL("https://www.example.edu/mycampus/course/view.php?id=7")).toBe(
      "https://www.example.edu/mycampus"
    )
  })
})

describe("getURLRegex", () => {
  const fileURL = "https://moodle.example.edu/pluginfile.php/12/mod_resource/content/1/notes.pdf"
  const otherFileURL = "https://moodle.example.edu/pluginfile.php/12/mod_resource/content/1/b.pdf"

  it("finds a file address behind another link on the same line", () => {
    const html =
      `<a class="btn" href="https://moodle.example.edu/course/view.php?id=7">Back</a>` +
      `<object type="application/pdf"><param name="src" value="${fileURL}"></object>`

    expect(html.match(getURLRegex("pluginfile"))).toEqual([fileURL])
  })

  it("finds every file address of a line on its own", () => {
    const html = `<span data-file="${fileURL}"></span><span data-file='${otherFileURL}'></span>`

    expect(html.match(getURLRegex("pluginfile"))).toEqual([fileURL, otherFileURL])
  })

  it("does not run from one address into the next inside the same attribute", () => {
    const html = `<div data-files="https://cdn.example.org/player.js,${fileURL}"></div>`
    const escapedJSON = `data-setup="{&quot;poster&quot;:&quot;https://cdn.example.org/p.png&quot;,&quot;src&quot;:&quot;${fileURL}&quot;}"`

    expect(html.match(getURLRegex("pluginfile"))).toEqual([fileURL])
    expect(escapedJSON.match(getURLRegex("pluginfile"))?.[0].startsWith(fileURL)).toBe(true)
  })

  it("stops at the quote of a link that opens the file in a new window", () => {
    const html = `<a href="${fileURL}" onclick="window.open('${fileURL}'); return false;">Notes</a>`

    expect(html.match(getURLRegex("pluginfile"))).toEqual([fileURL, fileURL])
  })

  it("does not take text between two addresses for a part of the address", () => {
    const text = `See https://www.example.org for details and ${fileURL} for the notes.`

    expect(text.match(getURLRegex("pluginfile"))).toEqual([fileURL])
  })

  it.each([
    "https://www.example.edu/moodle/course/view.php?id=7",
    "https://www.example.edu/lms/2026/moodle/course/view.php?id=7",
    "https://www.example.edu/~teaching/course/view.php?id=7",
    "https://moodle.example.edu:8443/course/view.php?id=7",
    "https://moodle.example.edu:8443/moodle/course/view.php?id=7",
    "http://192.168.1.20:8080/moodle/course/section.php?id=7",
    "http://localhost/course/view.php?id=7",
    "http://localhost:8000/moodle/course/view.php?id=7",
  ])("matches the whole address of the course page %s", (courseURL) => {
    expect(courseURL.match(getURLRegex("course"))).toEqual([courseURL])
  })

  it("matches a Moodle page that another address leads to", () => {
    const coursePage = "https://moodle.example.edu/course/view.php?id=7"

    expect(`https://web.archive.org/web/2026/${coursePage}`.match(getURLRegex("course"))).toEqual([
      coursePage,
    ])
    expect(
      `https://sso.example.edu/login?target=${coursePage}`.match(getURLRegex("course"))
    ).toEqual([coursePage])
  })

  it("does not match an address without the path of the page", () => {
    expect("https://moodle.example.edu/user/profile.php?id=7".match(getURLRegex("course"))).toBe(
      null
    )
    expect(
      "https://moodle.example.edu/mod/resource/view.php?id=3".match(getURLRegex("file"))
    ).toEqual(["https://moodle.example.edu/mod/resource/view.php?id=3"])
  })
})

import { describe, expect, it } from "vitest"

import { getMoodleBaseURL } from "@shared/regexHelpers"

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

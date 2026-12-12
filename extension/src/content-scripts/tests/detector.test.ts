import { parseHTML } from "linkedom"
import { afterEach, describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { detectPage, getSupportedPage } from "../detector"

describe("getSupportedPage", () => {
  it("detects a full course", () => {
    expect(getSupportedPage("https://moodle.example.edu/course/view.php?id=4822")).toBe("course")
  })

  it("routes a section query through the course content script", () => {
    expect(getSupportedPage("https://moodle.example.edu/course/view.php?id=4822&section=24")).toBe(
      "course"
    )
  })

  it("routes the dedicated section page through the course content script", () => {
    expect(getSupportedPage("https://moodle.example.edu/course/section.php?id=1299900")).toBe(
      "course"
    )
  })

  it("routes a sectionid query through the course content script", () => {
    expect(
      getSupportedPage("https://moodle.example.edu/course/view.php?id=1307&sectionid=106775")
    ).toBe("course")
  })

  it("keeps detecting other supported pages", () => {
    expect(getSupportedPage("https://moodle.example.edu/mod/quiz/view.php?id=7")).toBe("activity")
  })

  it("detects local fixture files by file name in dev builds", () => {
    expect(getSupportedPage("http://localhost:8080/fixtures/course-math.html")).toBe("course")
    expect(getSupportedPage("http://localhost:8080/fixtures/dashboard.html")).toBe("dashboard")
  })

  it("ignores the query string when matching fixture file names", () => {
    expect(
      getSupportedPage("https://moodle.example.edu/grade/report/user/index.php?id=5&course=42")
    ).toBeUndefined()
    expect(
      getSupportedPage("https://moodle.example.edu/user/view.php?id=3&course=42")
    ).toBeUndefined()
  })

  it("detects pages on hosts with long domain labels", () => {
    expect(getSupportedPage("https://elearning.university/course/view.php?id=7")).toBe("course")
    expect(getSupportedPage("https://moodle.example.university/my/")).toBe("dashboard")
    expect(getSupportedPage("https://learning.academy.international/mod/quiz/view.php?id=7")).toBe(
      "activity"
    )
  })

  it("does not mistake a host or path that starts with my for the dashboard", () => {
    expect(getSupportedPage("https://mymoodle.example.edu/course/view.php?id=7")).toBe("course")
    expect(getSupportedPage("https://moodle.example.edu/mymoodle/course/view.php?id=7")).toBe(
      "course"
    )
    expect(getSupportedPage("https://mymoodle.example.edu/mod/quiz/view.php?id=7")).toBe("activity")
    expect(getSupportedPage("https://moodle.example.edu/user/profile.php?id=7")).toBeUndefined()
    expect(getSupportedPage("https://mymoodle.example.edu/user/profile.php?id=7")).toBeUndefined()
  })

  it("detects the dashboard in all its forms", () => {
    expect(getSupportedPage("https://moodle.example.edu/my")).toBe("dashboard")
    expect(getSupportedPage("https://moodle.example.edu/my/")).toBe("dashboard")
    expect(getSupportedPage("https://moodle.example.edu/my/index.php")).toBe("dashboard")
    expect(getSupportedPage("https://moodle.example.edu/my/courses.php")).toBe("dashboard")
    expect(getSupportedPage("https://moodle.example.edu/my?lang=en")).toBe("dashboard")
    expect(getSupportedPage("https://moodle.example.edu/my#courses")).toBe("dashboard")
    expect(getSupportedPage("https://mymoodle.example.edu/moodle/my/")).toBe("dashboard")
    expect(getSupportedPage("https://moodle.example.edu/local/mycourses/")).toBe("dashboard")
    expect(getSupportedPage("https://moodle.example.edu/blocks/mycourses/view.php")).toBe(
      "dashboard"
    )
  })

  it("keeps the dashboard when its address also looks like a course or an activity", () => {
    expect(getSupportedPage("https://moodle.example.edu/mod/moodle/my/")).toBe("dashboard")
    expect(getSupportedPage("https://moodle.example.edu/mod/moodle/my/courses.php")).toBe(
      "dashboard"
    )
    expect(getSupportedPage("https://moodle.example.edu/my/?returnurl=/course/view.php?id=7")).toBe(
      "dashboard"
    )
    expect(
      getSupportedPage("https://moodle.example.edu/my/index.php#/mod/quiz/view.php?id=7")
    ).toBe("dashboard")
  })
})

describe("detectPage", () => {
  const storedURL = "https://moodle.example.edu/my"

  /** Opens a Moodle page at the given address and returns the default Moodle URL stored after. */
  async function visit(href: string): Promise<string> {
    const storage = {
      nUpdates: 0,
      options: { ...defaultExtensionOptions, defaultMoodleURL: storedURL },
    }
    vi.stubGlobal("chrome", {
      runtime: { sendMessage: vi.fn() },
      storage: {
        local: {
          get: vi.fn(async () => storage),
          set: vi.fn(async (items: object) => Object.assign(storage, items)),
        },
      },
    })
    vi.stubGlobal(
      "document",
      parseHTML('<html><body><div id="region-main"></div></body></html>').document
    )
    vi.stubGlobal("location", { href })

    detectPage()
    await new Promise((resolve) => setTimeout(resolve, 0))

    return storage.options.defaultMoodleURL
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("stores the dashboard of the visited site as the default Moodle URL", async () => {
    expect(await visit("https://lms.example.org/moodle/course/view.php?id=7")).toBe(
      "https://lms.example.org/moodle/my"
    )
    expect(await visit("https://mymoodle.example.edu/mod/quiz/view.php?id=7")).toBe(
      "https://mymoodle.example.edu/my"
    )
  })

  it("keeps the stored URL on pages that do not reveal the address of the site", async () => {
    expect(await visit("https://moodle.example.edu/user/profile.php?id=7")).toBe(storedURL)
    expect(await visit("https://mymoodle.example.edu/user/profile.php?id=7")).toBe(storedURL)
  })
})

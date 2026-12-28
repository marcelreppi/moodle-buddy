import { parseHTML } from "linkedom"
import { afterEach, describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { detectPage, getPageFromBodyId, getSupportedPage } from "../detector"

describe("getPageFromBodyId", () => {
  it("reads the dashboard, which is also the type of the course overview since Moodle 4.0", () => {
    expect(getPageFromBodyId("page-my-index")).toBe("dashboard")
  })

  it("reads course pages of every format, section pages and the list of resources", () => {
    expect(getPageFromBodyId("page-course-view-topics")).toBe("course")
    expect(getPageFromBodyId("page-course-view-weeks")).toBe("course")
    expect(getPageFromBodyId("page-course-view-tiles")).toBe("course")
    expect(getPageFromBodyId("page-course-view-section-topics")).toBe("course")
    expect(getPageFromBodyId("page-course-resources")).toBe("course")
  })

  it("reads the pages of activity modules except files", () => {
    expect(getPageFromBodyId("page-mod-assign-view")).toBe("activity")
    expect(getPageFromBodyId("page-mod-forum-discuss")).toBe("activity")
    expect(getPageFromBodyId("page-mod-quiz-attempt")).toBe("activity")
    expect(getPageFromBodyId("page-mod-resource-view")).toBeUndefined()
  })

  it("reads the page of a folder and none of its other scripts", () => {
    expect(getPageFromBodyId("page-mod-folder-view")).toBe("folder")
    expect(getPageFromBodyId("page-mod-folder-edit")).toBeUndefined()
    expect(getPageFromBodyId("page-mod-folder-index")).toBeUndefined()
  })

  it("reads the video service, which has a page script of its own", () => {
    expect(getPageFromBodyId("page-mod-videoservice-view")).toBe("videoservice")
  })

  it("does not decide for any other page", () => {
    expect(getPageFromBodyId("page-site-index")).toBeUndefined()
    expect(getPageFromBodyId("page-user-profile")).toBeUndefined()
    expect(getPageFromBodyId("page-course-index-category")).toBeUndefined()
    expect(getPageFromBodyId("page-course-edit")).toBeUndefined()
    expect(getPageFromBodyId("page-course-overview")).toBeUndefined()
    expect(getPageFromBodyId("page-local-mycourses-index")).toBeUndefined()
    expect(getPageFromBodyId("page-")).toBeUndefined()
    expect(getPageFromBodyId("my-index")).toBeUndefined()
    expect(getPageFromBodyId("")).toBeUndefined()
  })
})

describe("getSupportedPage", () => {
  it("trusts what the page says about itself over its address", () => {
    const site = "https://moodle.example.edu/mymoodle"
    expect(getSupportedPage(`${site}/course/view.php?id=7`, "page-course-view-topics")).toBe(
      "course"
    )
    expect(getSupportedPage(`${site}/mod/quiz/view.php?id=7`, "page-mod-quiz-view")).toBe(
      "activity"
    )
    expect(getSupportedPage(`${site}/my/`, "page-my-index")).toBe("dashboard")
    expect(getSupportedPage(`${site}/course/view.php?name=Algebra`, "page-course-view-weeks")).toBe(
      "course"
    )
  })

  it("does not take other pages of a course for the course they share the type with", () => {
    const site = "https://moodle.example.edu/moodle"
    const courseType = "page-course-view-topics"
    expect(getSupportedPage(`${site}/user/index.php?id=7`, "page-course-view-participants")).toBe(
      undefined
    )
    expect(getSupportedPage(`${site}/user/view.php?id=3&course=7`, courseType)).toBeUndefined()
    const participantsWithReturnURL = `${site}/user/index.php?id=7&returnurl=/course/view.php?id=7`
    expect(getSupportedPage(participantsWithReturnURL, courseType)).toBeUndefined()
    const participantsOfMyMoodle = "https://example.edu/mymoodle/user/index.php?id=7"
    expect(getSupportedPage(participantsOfMyMoodle, courseType)).toBeUndefined()
    expect(getSupportedPage(`${site}/report/view.php?courseid=7`, courseType)).toBeUndefined()
    expect(getSupportedPage(`${site}/course/modedit.php?update=9`, "page-mod-quiz-mod")).toBe(
      undefined
    )
  })

  it("trusts the declared type at an address that names no script", () => {
    const site = "https://moodle.example.edu"
    expect(getSupportedPage(`${site}/course/algebra`, "page-course-view-topics")).toBe("course")
    expect(getSupportedPage(`${site}/algebra/quiz-1`, "page-mod-quiz-view")).toBe("activity")
  })

  it("detects the pages of the video service and not an activity", () => {
    const service = "https://moodle.example.edu/mod/videoservice/view.php/cm/7"
    expect(getSupportedPage(`${service}/browse`)).toBe("videoservice")
    expect(getSupportedPage(`${service}/video/3/view`)).toBe("videoservice")
    expect(getSupportedPage(`${service}/browse`, "page-mod-videoservice-view")).toBe("videoservice")
    expect(getSupportedPage("https://moodle.example.edu/mod/video/view.php?id=7")).toBe("activity")
  })

  it("goes by the address when the page names no supported type", () => {
    const site = "https://moodle.example.edu"
    expect(getSupportedPage(`${site}/course/view.php?id=7`, "")).toBe("course")
    expect(getSupportedPage(`${site}/local/mycourses/`, "page-local-mycourses-index")).toBe(
      "dashboard"
    )
    expect(getSupportedPage(`${site}/user/profile.php?id=7`, "page-user-profile")).toBeUndefined()
    expect(getSupportedPage(`${site}/mod/resource/view.php?id=7`, "")).toBeUndefined()
  })

  it("detects the page of a folder by what it says about itself or by its address", () => {
    const site = "https://moodle.example.edu/moodle"
    expect(getSupportedPage(`${site}/mod/folder/view.php?id=7`, "page-mod-folder-view")).toBe(
      "folder"
    )
    expect(getSupportedPage(`${site}/mod/folder/view.php?id=7&forceview=1#maincontent`)).toBe(
      "folder"
    )
    expect(getSupportedPage(`${site}/mod/folder/view.php`)).toBe("folder")
    expect(getSupportedPage(`${site}/mod/folder/edit.php?id=7`)).toBeUndefined()
    expect(getSupportedPage(`${site}/mod/folder/download_folder.php?id=7`)).toBeUndefined()
    expect(
      getSupportedPage(`${site}/login/index.php?wantsurl=/mod/folder/view.php`, "page-login-index")
    ).toBeUndefined()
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
  let detectedPage: ReturnType<typeof detectPage>

  /** Opens a Moodle page at the given address and returns the default Moodle URL stored after. */
  async function visit(href: string, bodyId = ""): Promise<string> {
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
      parseHTML(`<html><body id="${bodyId}"><div id="region-main"></div></body></html>`).document
    )
    vi.stubGlobal("location", { href })

    detectedPage = detectPage()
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

  it("reads the type of the page from the body of the document", async () => {
    await visit("https://moodle.example.edu/mymoodle/course/view.php?id=7")
    expect(detectedPage).toBe("course")

    await visit("https://moodle.example.edu/local/home/index.php", "page-my-index")
    expect(detectedPage).toBe("dashboard")
  })

  it("keeps the stored URL on pages that do not reveal the address of the site", async () => {
    expect(await visit("https://moodle.example.edu/user/profile.php?id=7")).toBe(storedURL)
    expect(await visit("https://mymoodle.example.edu/user/profile.php?id=7")).toBe(storedURL)
  })
})

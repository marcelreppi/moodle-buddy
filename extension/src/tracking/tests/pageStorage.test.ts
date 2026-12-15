import { afterEach, describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { SECTION_NUMBERING } from "@shared/sectionNumbering"
import { CourseData } from "types"
import { clearCourseContexts, chromePageStorage } from "../pageStorage"
import { createMemoryPageStorage } from "./memoryPageStorage"

const data: CourseData = {
  seenResources: ["a.pdf"],
  newResources: [],
  seenActivities: [],
  newActivities: [],
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("chromePageStorage", () => {
  it("reads and writes one page entry without touching the others", async () => {
    const local: Record<string, unknown> = {
      options: defaultExtensionOptions,
      courseData: { "other-page": data },
    }
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: vi.fn(async (key: string) => ({ [key]: local[key] })),
          set: vi.fn(async (items: Record<string, unknown>) => Object.assign(local, items)),
        },
      },
    })

    expect(await chromePageStorage.getOptions()).toBe(defaultExtensionOptions)
    expect(await chromePageStorage.getPageData("page")).toBeUndefined()

    await chromePageStorage.setPageData("page", data)

    expect(local.courseData).toEqual({ "other-page": data, page: data })
    expect(await chromePageStorage.getPageData("page")).toEqual(data)
  })
})

describe("course context", () => {
  const courseLink = "https://moodle.example.edu/course/view.php?id=42"
  const context = {
    positionBySectionName: { General: 1 },
    positionByMoodleNumber: { 0: 1 },
    sectionByModuleKey: {},
    updatedAt: 1,
  }

  it("keeps concurrent course writes independent and clears only the cache", async () => {
    const local: Record<string, unknown> = {
      courseData: data,
      sectionNumbering: SECTION_NUMBERING.COURSE,
    }
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: async (key?: string) => (key ? { [key]: local[key] } : local),
          set: async (items: Record<string, unknown>) => Object.assign(local, items),
          remove: async (keys: string[]) => keys.forEach((key) => delete local[key]),
        },
      },
    })

    expect(await chromePageStorage.getCourseContext(courseLink)).toBeUndefined()
    const other = { ...context, updatedAt: 2 }
    await Promise.all([
      chromePageStorage.setCourseContext(courseLink, context),
      chromePageStorage.setCourseContext("other", other),
    ])
    expect(await chromePageStorage.getCourseContext(courseLink)).toEqual(context)
    expect(await chromePageStorage.getCourseContext("other")).toEqual(other)

    await clearCourseContexts()
    expect(local).toEqual({ courseData: data, sectionNumbering: SECTION_NUMBERING.COURSE })
  })

  describe("loading a page", () => {
    function stubFetch(response: { ok: boolean; url: string; text?: string }) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ ...response, text: async () => response.text ?? "" }))
      )
      vi.stubGlobal(
        "DOMParser",
        class {
          parseFromString(text: string) {
            return { parsedFrom: text }
          }
        }
      )
    }

    it("returns the parsed page", async () => {
      stubFetch({ ok: true, url: courseLink, text: "<html></html>" })
      expect(await chromePageStorage.fetchDocument?.(courseLink)).toEqual({
        parsedFrom: "<html></html>",
      })
    })

    it("returns nothing when Moodle answers with an error", async () => {
      stubFetch({ ok: false, url: courseLink })
      expect(await chromePageStorage.fetchDocument?.(courseLink)).toBeUndefined()
    })

    it("returns nothing when Moodle answers with another page, e.g. the login page", async () => {
      stubFetch({ ok: true, url: "https://moodle.example.edu/login/index.php" })
      expect(await chromePageStorage.fetchDocument?.(courseLink)).toBeUndefined()
    })
  })

  it("can be loaded from given pages by the in-memory storage", async () => {
    const options = defaultExtensionOptions
    const document = {} as Document

    expect(createMemoryPageStorage({ options }).fetchDocument).toBeUndefined()
    const storage = createMemoryPageStorage({ options, documents: { [courseLink]: document } })
    expect(await storage.fetchDocument?.(courseLink)).toBe(document)
    expect(await storage.fetchDocument?.("other")).toBeUndefined()
  })
})

describe("section numbering", () => {
  const withSectionNumbers = { ...defaultExtensionOptions, prependSectionIndexToFolderName: true }

  function stubStorage(local: Record<string, unknown>) {
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: vi.fn(async (keys: string[]) =>
            Object.fromEntries(keys.filter((key) => key in local).map((key) => [key, local[key]]))
          ),
        },
      },
    })
  }

  it("is read from the storage", async () => {
    stubStorage({ options: withSectionNumbers, sectionNumbering: SECTION_NUMBERING.MOODLE })
    expect(await chromePageStorage.getSectionNumbering()).toBe(SECTION_NUMBERING.MOODLE)

    stubStorage({ options: defaultExtensionOptions, sectionNumbering: SECTION_NUMBERING.COURSE })
    expect(await chromePageStorage.getSectionNumbering()).toBe(SECTION_NUMBERING.COURSE)
  })

  it("follows the options when a storage of an older version has none", async () => {
    stubStorage({ options: withSectionNumbers })
    expect(await chromePageStorage.getSectionNumbering()).toBe(SECTION_NUMBERING.COURSE)

    stubStorage({ options: defaultExtensionOptions })
    expect(await chromePageStorage.getSectionNumbering()).toBe(SECTION_NUMBERING.MOODLE)

    stubStorage({})
    expect(await chromePageStorage.getSectionNumbering()).toBe(SECTION_NUMBERING.MOODLE)
  })

  it("can be set for the in-memory storage", async () => {
    const options = defaultExtensionOptions
    expect(await createMemoryPageStorage({ options }).getSectionNumbering()).toBe(
      SECTION_NUMBERING.MOODLE
    )
    expect(
      await createMemoryPageStorage({
        options,
        sectionNumbering: SECTION_NUMBERING.COURSE,
      }).getSectionNumbering()
    ).toBe(SECTION_NUMBERING.COURSE)
    expect(
      await createMemoryPageStorage({ options: withSectionNumbers }).getSectionNumbering()
    ).toBe(SECTION_NUMBERING.COURSE)
  })
})

describe("createMemoryPageStorage", () => {
  it("writes into the given course data", async () => {
    const courseData = {}
    const storage = createMemoryPageStorage({ options: defaultExtensionOptions, courseData })

    await storage.setPageData("page", data)

    expect(courseData).toEqual({ page: data })
  })
})

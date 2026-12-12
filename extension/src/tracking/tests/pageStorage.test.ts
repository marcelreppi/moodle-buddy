import { afterEach, describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { CourseData } from "types"
import { chromePageStorage, createMemoryPageStorage } from "../pageStorage"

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
  const context = { sections: { General: { position: 1, number: 0 } }, modules: {}, updatedAt: 1 }

  it("is stored per course without touching the others", async () => {
    const local: Record<string, unknown> = { courseContext: { other: context } }
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: vi.fn(async (key: string) => ({ [key]: local[key] })),
          set: vi.fn(async (items: Record<string, unknown>) => Object.assign(local, items)),
        },
      },
    })

    expect(await chromePageStorage.getCourseContext(courseLink)).toBeUndefined()
    await chromePageStorage.setCourseContext(courseLink, context)

    expect(local.courseContext).toEqual({ other: context, [courseLink]: context })
    expect(await chromePageStorage.getCourseContext(courseLink)).toEqual(context)
  })

  it("is read from and written to a storage of an older version, which has none", async () => {
    const local: Record<string, unknown> = {}
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: vi.fn(async (key: string) => ({ [key]: local[key] })),
          set: vi.fn(async (items: Record<string, unknown>) => Object.assign(local, items)),
        },
      },
    })

    expect(await chromePageStorage.getCourseContext(courseLink)).toBeUndefined()
    await chromePageStorage.setCourseContext(courseLink, context)
    expect(local.courseContext).toEqual({ [courseLink]: context })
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
    stubStorage({ options: withSectionNumbers, sectionNumbering: "moodle" })
    expect(await chromePageStorage.getSectionNumbering()).toBe("moodle")

    stubStorage({ options: defaultExtensionOptions, sectionNumbering: "course" })
    expect(await chromePageStorage.getSectionNumbering()).toBe("course")
  })

  it("follows the options when a storage of an older version has none", async () => {
    stubStorage({ options: withSectionNumbers })
    expect(await chromePageStorage.getSectionNumbering()).toBe("course")

    stubStorage({ options: defaultExtensionOptions })
    expect(await chromePageStorage.getSectionNumbering()).toBe("moodle")

    stubStorage({})
    expect(await chromePageStorage.getSectionNumbering()).toBe("moodle")
  })

  it("can be set for the in-memory storage", async () => {
    const options = defaultExtensionOptions
    expect(await createMemoryPageStorage({ options }).getSectionNumbering()).toBe("moodle")
    expect(
      await createMemoryPageStorage({ options, sectionNumbering: "course" }).getSectionNumbering()
    ).toBe("course")
    expect(
      await createMemoryPageStorage({ options: withSectionNumbers }).getSectionNumbering()
    ).toBe("course")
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

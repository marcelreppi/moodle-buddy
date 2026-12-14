import { afterEach, describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { SECTION_NUMBERING } from "@shared/sectionNumbering"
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

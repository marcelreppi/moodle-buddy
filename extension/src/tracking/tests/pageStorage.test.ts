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

describe("createMemoryPageStorage", () => {
  it("writes into the given course data", async () => {
    const courseData = {}
    const storage = createMemoryPageStorage({ options: defaultExtensionOptions, courseData })

    await storage.setPageData("page", data)

    expect(courseData).toEqual({ page: data })
  })
})

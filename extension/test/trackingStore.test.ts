import { afterEach, describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "../src/shared/defaultExtensionOptions"
import type { PageStorage } from "../src/tracking/pageStorage"
import type { PageScan } from "../src/tracking/tracking"
import type { CourseData, Resource } from "../src/types"
import { type FakeBrowser, createFakeBrowser } from "./fakeBrowser"
import { COURSE_LINK, MOODLE, pluginFile } from "./moodleFakes"

const OTHER_COURSE_LINK = `${MOODLE}/course/view.php?id=2`
const STORAGE_FAILURE = "The storage is full"

const lecture = pluginFile({ name: "lecture.pdf" })
const exercise = pluginFile({
  name: "exercise.pdf",
  href: `${MOODLE}/pluginfile.php/12/mod_resource/content/1/exercise.pdf`,
})

function seen(resources: Resource[]): CourseData {
  return {
    seenResources: resources.map((resource) => resource.href),
    newResources: [],
    seenActivities: [],
    newActivities: [],
  }
}

function scanOf(resources: Resource[]): PageScan {
  return {
    items: { resources, activities: [] },
    hrefsWithUnknownDate: [],
    detectFileUpdates: false,
  }
}

let browser: FakeBrowser
let pageStorage: PageStorage

async function startBackground(storedValues: Record<string, unknown>) {
  vi.resetModules()
  browser = createFakeBrowser({ options: defaultExtensionOptions, ...storedValues })
  vi.stubGlobal("chrome", browser.chrome)
  await import("../src/background-scripts/trackingStore")
  pageStorage = (await import("../src/tracking/pageStorage")).chromePageStorage
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("what a page asks the background script to store", () => {
  it("is a scan that is compared with the stored data and answered with the result", async () => {
    await startBackground({ courseData: { [COURSE_LINK]: seen([lecture]) } })

    const result = await pageStorage.trackScan(COURSE_LINK, scanOf([lecture, exercise]))

    expect(result.resources.map(({ isNew }) => isNew)).toEqual([false, true])
    expect(browser.storage().courseData[COURSE_LINK].newResources).toEqual([exercise.href])
  })

  it("keeps what two pages changed at the same moment", async () => {
    await startBackground({
      courseData: { [COURSE_LINK]: seen([lecture]), [OTHER_COURSE_LINK]: seen([lecture]) },
    })

    await Promise.all([
      pageStorage.trackScan(COURSE_LINK, scanOf([lecture, exercise])),
      pageStorage.trackScan(OTHER_COURSE_LINK, scanOf([lecture, exercise])),
    ])

    const { courseData } = browser.storage()
    expect(courseData[COURSE_LINK].newResources).toEqual([exercise.href])
    expect(courseData[OTHER_COURSE_LINK].newResources).toEqual([exercise.href])
  })

  it("does not announce a file again that was marked while the page was scanned", async () => {
    await startBackground({ courseData: { [COURSE_LINK]: seen([lecture]) } })
    const found = await pageStorage.trackScan(COURSE_LINK, scanOf([lecture, exercise]))
    const scanThatStartedBeforeTheMark = scanOf([lecture, exercise])

    await pageStorage.markAsSeen(COURSE_LINK, { items: found })
    const result = await pageStorage.trackScan(COURSE_LINK, scanThatStartedBeforeTheMark)

    expect(result.resources.map(({ isNew }) => isNew)).toEqual([false, false])
    expect(browser.storage().courseData[COURSE_LINK].newResources).toEqual([])
  })

  it("is a marking that also lowers the number of updates of a watched course", async () => {
    await startBackground({
      courseData: { [COURSE_LINK]: seen([lecture]) },
      nUpdatesByCourseLink: { [COURSE_LINK]: 1 },
      nUpdates: 1,
    })
    const found = await pageStorage.trackScan(COURSE_LINK, scanOf([lecture, exercise]))

    await pageStorage.markAsSeen(COURSE_LINK, { items: found })

    expect(browser.storage()).toMatchObject({
      nUpdatesByCourseLink: { [COURSE_LINK]: 0 },
      nUpdates: 0,
    })
  })

  it("is the list of courses to count, whose numbers come from what is stored for them", async () => {
    const deletedCourseLink = `${MOODLE}/course/view.php?id=9`
    await startBackground({
      courseData: { [COURSE_LINK]: seen([lecture]), [OTHER_COURSE_LINK]: seen([lecture]) },
      nUpdatesByCourseLink: { [COURSE_LINK]: 2, [deletedCourseLink]: 4 },
      nUpdates: 6,
    })
    await pageStorage.trackScan(OTHER_COURSE_LINK, scanOf([lecture, exercise]))
    const { countUpdatesOfCourses } = await import("../src/tracking/pageStorage")

    await countUpdatesOfCourses([COURSE_LINK, OTHER_COURSE_LINK])

    expect(browser.storage()).toMatchObject({
      nUpdatesByCourseLink: { [COURSE_LINK]: 2, [OTHER_COURSE_LINK]: 1 },
      nUpdates: 3,
    })
    expect(Object.keys(browser.storage().nUpdatesByCourseLink)).toHaveLength(2)
  })

  it("does not count a course of which neither a number nor a scan is stored", async () => {
    await startBackground({ nUpdatesByCourseLink: {}, nUpdates: 0 })
    const { countUpdatesOfCourses } = await import("../src/tracking/pageStorage")

    await countUpdatesOfCourses([COURSE_LINK])

    expect(browser.storage().nUpdatesByCourseLink).toEqual({})
  })

  it("keeps a total that an earlier version stored until the courses are counted", async () => {
    const storedByEarlierVersion = { nUpdatesByCourseLink: {}, nUpdates: 2 }
    await startBackground({
      courseData: { [COURSE_LINK]: seen([lecture]) },
      ...storedByEarlierVersion,
    })
    const found = await pageStorage.trackScan(COURSE_LINK, scanOf([lecture, exercise]))
    await pageStorage.markAsSeen(COURSE_LINK, { items: found })
    expect(browser.storage()).toMatchObject(storedByEarlierVersion)

    const { countUpdatesOfCourses } = await import("../src/tracking/pageStorage")
    await countUpdatesOfCourses([COURSE_LINK])

    expect(browser.storage()).toMatchObject({
      nUpdatesByCourseLink: { [COURSE_LINK]: 0 },
      nUpdates: 0,
    })
  })

  it("is a scan that announces a file again whose date is earlier than the seen one", async () => {
    const seenOnWednesday = { ...lecture, lastModified: "Wed, 03 Jun 2026 08:00:00 GMT" }
    const restoredFromMonday = { ...lecture, lastModified: "Mon, 01 Jun 2026 08:00:00 GMT" }
    const detectingUpdates = (resource: Resource) => ({
      ...scanOf([resource]),
      detectFileUpdates: true,
    })
    await startBackground({
      courseData: {},
      nUpdatesByCourseLink: { [COURSE_LINK]: 0 },
      nUpdates: 0,
    })
    await pageStorage.trackScan(COURSE_LINK, detectingUpdates(seenOnWednesday))

    const result = await pageStorage.trackScan(COURSE_LINK, detectingUpdates(restoredFromMonday))

    expect(result.resources[0].isUpdated).toBe(true)
    expect(browser.storage().nUpdates).toBe(1)
  })

  it("is a scan that stores the number of updates of a counted course with its data", async () => {
    await startBackground({
      courseData: { [COURSE_LINK]: seen([lecture]), [OTHER_COURSE_LINK]: seen([lecture]) },
      nUpdatesByCourseLink: { [COURSE_LINK]: 0 },
      nUpdates: 0,
    })

    await pageStorage.trackScan(COURSE_LINK, scanOf([lecture, exercise]))
    await pageStorage.trackScan(OTHER_COURSE_LINK, scanOf([lecture, exercise]))

    expect(browser.storage()).toMatchObject({
      nUpdatesByCourseLink: { [COURSE_LINK]: 1 },
      nUpdates: 1,
    })
    expect(Object.keys(browser.storage().nUpdatesByCourseLink)).toEqual([COURSE_LINK])
  })

  it("counts a file that is listed twice as often as the page announces it", async () => {
    await startBackground({
      courseData: { [COURSE_LINK]: seen([lecture]) },
      nUpdatesByCourseLink: { [COURSE_LINK]: 0 },
      nUpdates: 0,
    })

    const result = await pageStorage.trackScan(COURSE_LINK, scanOf([lecture, exercise, exercise]))

    expect(result.resources.filter(({ isNew }) => isNew)).toHaveLength(2)
    expect(browser.storage().nUpdates).toBe(2)
  })

  it("no longer counts a replaced file that was removed before it was seen", async () => {
    const replacement = { ...lecture, href: exercise.href }
    await startBackground({
      courseData: {},
      nUpdatesByCourseLink: { [COURSE_LINK]: 0 },
      nUpdates: 0,
    })
    await pageStorage.trackScan(COURSE_LINK, scanOf([lecture]))
    await pageStorage.trackScan(COURSE_LINK, scanOf([replacement]))
    expect(browser.storage().nUpdates).toBe(1)

    const afterRemoval = await pageStorage.trackScan(COURSE_LINK, scanOf([]))
    expect(browser.storage().nUpdates).toBe(0)

    await pageStorage.markAsSeen(COURSE_LINK, { items: afterRemoval })
    await pageStorage.trackScan(COURSE_LINK, scanOf([]))
    expect(browser.storage().nUpdates).toBe(0)
  })

  it("reads the stored data once for every change", async () => {
    await startBackground({ courseData: { [COURSE_LINK]: seen([lecture]) } })
    const found = await pageStorage.trackScan(COURSE_LINK, scanOf([lecture, exercise]))
    browser.chrome.storage.local.get.mockClear()

    await pageStorage.markAsSeen(COURSE_LINK, { items: found })

    expect(browser.chrome.storage.local.get).toHaveBeenCalledTimes(1)
  })

  it("answers a marking of a page that was never scanned without a result", async () => {
    await startBackground({ courseData: {} })

    const result = await pageStorage.markAsSeen(COURSE_LINK, {
      items: { resources: [lecture], activities: [] },
    })

    expect(result).toBeUndefined()
    expect(browser.storage().courseData).toEqual({})
  })

  it("is refused with the reason when it could not be stored, and the next one is stored", async () => {
    await startBackground({ courseData: { [COURSE_LINK]: seen([lecture]) } })
    browser.chrome.storage.local.set.mockRejectedValueOnce(new Error(STORAGE_FAILURE))

    const failedScan = pageStorage.trackScan(COURSE_LINK, scanOf([lecture, exercise]))
    const nextScan = pageStorage.trackScan(COURSE_LINK, scanOf([lecture, exercise]))

    await expect(failedScan).rejects.toThrow(STORAGE_FAILURE)
    await expect(nextScan).resolves.toMatchObject({ data: { newResources: [exercise.href] } })
  })
})

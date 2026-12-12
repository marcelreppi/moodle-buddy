import {
  CourseData,
  ExtensionOptions,
  ExtensionStorage,
  SectionNumbering,
  StoredCourseData,
} from "types"
import { loadOptions } from "@shared/options"
import { resolveSectionNumbering } from "@shared/sectionNumbering"

/**
 * Storage used while scanning a page: the current options and the tracking data stored per page
 * link. This is the only place where scanning touches `chrome.storage`.
 */
export interface PageStorage {
  getOptions(): Promise<ExtensionOptions>
  getSectionNumbering(): Promise<SectionNumbering>
  getPageData(link: string): Promise<CourseData | undefined>
  setPageData(link: string, data: CourseData): Promise<void>
}

export const chromePageStorage: PageStorage = {
  getOptions() {
    return loadOptions()
  },

  async getSectionNumbering() {
    const { sectionNumbering, options } = (await chrome.storage.local.get([
      "sectionNumbering",
      "options",
    ])) as Partial<ExtensionStorage>
    return resolveSectionNumbering(sectionNumbering, options)
  },

  async getPageData(link) {
    const { courseData } = (await chrome.storage.local.get("courseData")) as ExtensionStorage
    return courseData?.[link]
  },

  async setPageData(link, data) {
    const { courseData } = (await chrome.storage.local.get("courseData")) as ExtensionStorage
    await chrome.storage.local.set({
      courseData: { ...courseData, [link]: data },
    } satisfies Partial<ExtensionStorage>)
  },
}

export interface MemoryPageStorage extends PageStorage {
  courseData: StoredCourseData
}

/**
 * In-memory storage for tests. Accepts an `ExtensionStorage`-shaped object and writes tracking
 * data into its `courseData`, so tests can inspect what a scan stored.
 */
export function createMemoryPageStorage({
  options,
  courseData = {},
  sectionNumbering,
}: Pick<ExtensionStorage, "options"> &
  Partial<Pick<ExtensionStorage, "courseData" | "sectionNumbering">>): MemoryPageStorage {
  return {
    courseData,
    async getOptions() {
      return options
    },
    async getSectionNumbering() {
      return resolveSectionNumbering(sectionNumbering, options)
    },
    async getPageData(link) {
      return this.courseData[link]
    },
    async setPageData(link, data) {
      this.courseData[link] = data
    },
  }
}

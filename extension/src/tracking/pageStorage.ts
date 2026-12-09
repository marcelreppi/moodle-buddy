import { CourseData, ExtensionOptions, ExtensionStorage, StoredCourseData } from "types"

/**
 * Storage used while scanning a page: the current options and the tracking data stored per page
 * link. This is the only place where scanning touches `chrome.storage`.
 */
export interface PageStorage {
  getOptions(): Promise<ExtensionOptions>
  getPageData(link: string): Promise<CourseData | undefined>
  setPageData(link: string, data: CourseData): Promise<void>
}

export const chromePageStorage: PageStorage = {
  async getOptions() {
    const { options } = (await chrome.storage.local.get("options")) as ExtensionStorage
    return options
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
}: Pick<ExtensionStorage, "options"> &
  Partial<Pick<ExtensionStorage, "courseData">>): MemoryPageStorage {
  return {
    courseData,
    async getOptions() {
      return options
    },
    async getPageData(link) {
      return this.courseData[link]
    },
    async setPageData(link, data) {
      this.courseData[link] = data
    },
  }
}

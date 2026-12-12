import {
  CourseContext,
  CourseData,
  ExtensionOptions,
  ExtensionStorage,
  SectionNumbering,
  StoredCourseContext,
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
  getCourseContext(courseLink: string): Promise<CourseContext | undefined>
  setCourseContext(courseLink: string, context: CourseContext): Promise<void>
  /**
   * Loads the page at `url`. Resolves to undefined when the page cannot be loaded. A storage
   * without it never loads anything: pages then rely on stored context and on themselves.
   */
  fetchDocument?(url: string): Promise<Document | undefined>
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

  async getCourseContext(courseLink) {
    const { courseContext } = (await chrome.storage.local.get(
      "courseContext"
    )) as Partial<ExtensionStorage>
    return courseContext?.[courseLink]
  },

  async setCourseContext(courseLink, context) {
    const { courseContext } = (await chrome.storage.local.get(
      "courseContext"
    )) as Partial<ExtensionStorage>
    await chrome.storage.local.set({
      courseContext: { ...courseContext, [courseLink]: context },
    } satisfies Partial<ExtensionStorage>)
  },

  async fetchDocument(url) {
    const response = await fetch(url)
    // Moodle answers with another page when the course is not available, e.g. the login page
    if (!response.ok || response.url !== url) return undefined

    return new DOMParser().parseFromString(await response.text(), "text/html")
  },
}

export interface MemoryPageStorage extends PageStorage {
  courseData: StoredCourseData
  courseContext: StoredCourseContext
}

/**
 * In-memory storage for tests. Accepts an `ExtensionStorage`-shaped object and writes tracking
 * data into its `courseData`, so tests can inspect what a scan stored.
 */
export function createMemoryPageStorage({
  options,
  courseData = {},
  courseContext = {},
  sectionNumbering,
  documents,
}: Pick<ExtensionStorage, "options"> &
  Partial<Pick<ExtensionStorage, "courseData" | "courseContext" | "sectionNumbering">> & {
    /** The pages `fetchDocument` can load, by their link. Without it nothing is loaded. */
    documents?: Record<string, Document>
  }): MemoryPageStorage {
  const storage: MemoryPageStorage = {
    courseData,
    courseContext,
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
    async getCourseContext(courseLink) {
      return this.courseContext[courseLink]
    },
    async setCourseContext(courseLink, context) {
      this.courseContext[courseLink] = context
    },
  }

  if (documents) {
    storage.fetchDocument = async (url) => documents[url]
  }

  return storage
}

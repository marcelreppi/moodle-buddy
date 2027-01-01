import pLimit from "p-limit"
import { CourseContext, CourseData, ExtensionOptions, ExtensionStorage } from "types"
import { loadOptions } from "@shared/options"
import { SectionNumbering, resolveSectionNumbering } from "@shared/sectionNumbering"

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
  fetchDocument?(url: string): Promise<Document | undefined>
}

// One storage key per course: the background scan scans several courses at the same time, and
// with one shared object a scan would overwrite what another one has just stored.
const COURSE_CONTEXT_KEY_PREFIX = "courseContext:"

const COURSE_PAGE_TIMEOUT_MS = 10_000
const COURSE_DATA_WRITE_CONCURRENCY = 1

// Multiple courses can finish scanning concurrently while sharing the single `courseData` key.
const serializeCourseDataWrite = pLimit(COURSE_DATA_WRITE_CONCURRENCY)

function getCourseContextKey(courseLink: string): string {
  return `${COURSE_CONTEXT_KEY_PREFIX}${courseLink}`
}

export async function clearCourseContexts(): Promise<void> {
  const storageKeys = Object.keys(await chrome.storage.local.get())
  const courseContextKeys = storageKeys.filter((key) => key.startsWith(COURSE_CONTEXT_KEY_PREFIX))
  await chrome.storage.local.remove(courseContextKeys)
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

  setPageData(link, data) {
    return serializeCourseDataWrite(async () => {
      const { courseData } = (await chrome.storage.local.get("courseData")) as ExtensionStorage
      await chrome.storage.local.set({
        courseData: { ...courseData, [link]: data },
      } satisfies Partial<ExtensionStorage>)
    })
  },

  async getCourseContext(courseLink) {
    const key = getCourseContextKey(courseLink)
    const storedValues = await chrome.storage.local.get(key)
    return storedValues[key] as CourseContext | undefined
  },

  async setCourseContext(courseLink, context) {
    await chrome.storage.local.set({ [getCourseContextKey(courseLink)]: context })
  },

  async fetchDocument(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(COURSE_PAGE_TIMEOUT_MS) })
    // Moodle redirects to another page, like the login, when the course is not available
    const wasRedirected = response.url !== url
    if (!response.ok || wasRedirected) {
      return undefined
    }

    return new DOMParser().parseFromString(await response.text(), "text/html")
  },
}

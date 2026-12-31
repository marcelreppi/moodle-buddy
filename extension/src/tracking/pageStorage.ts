import { CourseContext, CourseData, ExtensionOptions, ExtensionStorage } from "types"
import { loadOptions } from "@shared/options"
import { SectionNumbering, resolveSectionNumbering } from "@shared/sectionNumbering"
import type { PageScan, SeenMarking, TrackingResult } from "./tracking"
import {
  TRACKING_OPERATION,
  TRACKING_PORT,
  TrackingRequest,
  TrackingResponse,
} from "./trackingRequest"

/**
 * Storage used while scanning a page: the current options and the tracking data stored per page
 * link. This is the only place where scanning touches `chrome.storage`.
 *
 * The tracking data is never written as a whole. A page hands in what it scanned or what was
 * seen, and that is applied to the data that is stored at that moment. Otherwise a scan that
 * takes seconds would overwrite what a download has marked as seen in the meantime.
 */
export interface PageStorage {
  getOptions(): Promise<ExtensionOptions>
  getSectionNumbering(): Promise<SectionNumbering>
  getPageData(link: string): Promise<CourseData | undefined>
  trackScan(link: string, scan: PageScan): Promise<TrackingResult>
  /** Resolves without a result when nothing is stored for the page. */
  markAsSeen(link: string, marking: SeenMarking): Promise<CourseData | undefined>
  getCourseContext(courseLink: string): Promise<CourseContext | undefined>
  setCourseContext(courseLink: string, context: CourseContext): Promise<void>
  fetchDocument?(url: string): Promise<Document | undefined>
}

// One storage key per course: the background scan scans several courses at the same time, and
// with one shared object a scan would overwrite what another one has just stored.
const COURSE_CONTEXT_KEY_PREFIX = "courseContext:"

const COURSE_PAGE_TIMEOUT_MS = 10_000

const NO_ANSWER_MESSAGE = "The background script did not answer the tracking request"

/** The tracking data could not be read or changed. Moodle has nothing to do with it. */
export class TrackingRequestError extends Error {}

/**
 * Lets the background script change the tracking data. It is the only one that writes it, one
 * change after the other, because every page and the downloader share one storage entry.
 */
function requestTracking<T>(request: TrackingRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const port = chrome.runtime.connect({ name: TRACKING_PORT })
    port.onMessage.addListener(({ result, error }: TrackingResponse) => {
      port.disconnect()
      if (error !== undefined) {
        reject(new TrackingRequestError(error))
        return
      }
      resolve(result as T)
    })
    port.onDisconnect.addListener(() => {
      // The browser reports an error that nobody has read
      void chrome.runtime.lastError
      reject(new TrackingRequestError(NO_ANSWER_MESSAGE))
    })
    port.postMessage(request)
  })
}

/** Makes the given courses the ones whose updates are counted for the extension icon. */
export function countUpdatesOfCourses(courseLinks: string[]): Promise<void> {
  return requestTracking({ operation: TRACKING_OPERATION.COUNT_COURSES, courseLinks })
}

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

  trackScan(pageLink, scan) {
    return requestTracking({ operation: TRACKING_OPERATION.SCAN, pageLink, scan })
  },

  markAsSeen(pageLink, marking) {
    return requestTracking({ operation: TRACKING_OPERATION.MARK_AS_SEEN, pageLink, marking })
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

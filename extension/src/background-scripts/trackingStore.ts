import { CourseData, ExtensionStorage, UpdateCountByCourseLink } from "types"
import logger from "@shared/logger"
import {
  PageScan,
  SeenMarking,
  TrackingResult,
  countUpdates,
  trackScan,
  trackSeenMarking,
} from "../tracking/tracking"
import {
  TRACKING_OPERATION,
  TRACKING_PORT,
  TrackingRequest,
  TrackingResponse,
} from "../tracking/trackingRequest"

interface Tracking {
  courseData: Record<string, CourseData>
  /** Only courses of the dashboard are counted. Other pages have no share in the total. */
  updateCounts: UpdateCountByCourseLink
}

type TrackingChange<T> = Partial<Tracking> & { result: T }

// The data of all pages is one storage entry, so a change has to read it, change it and write
// it back before the next change reads it
let previousChange: Promise<unknown> = Promise.resolve()

/** Runs a change of the tracking data after all changes that were asked for earlier. */
export function changeTrackingData<T>(change: () => Promise<T>): Promise<T> {
  const result = previousChange.then(change)
  previousChange = result.catch(() => {})
  return result
}

function getTotalUpdateCount(updateCounts: UpdateCountByCourseLink): number {
  return Object.values(updateCounts).reduce((total, updateCount) => total + updateCount, 0)
}

function changeTracking<T>(change: (tracking: Tracking) => TrackingChange<T>): Promise<T> {
  return changeTrackingData(async () => {
    const stored = (await chrome.storage.local.get([
      "courseData",
      "nUpdatesByCourseLink",
    ])) as Partial<ExtensionStorage>
    const { result, courseData, updateCounts } = change({
      courseData: stored.courseData ?? {},
      updateCounts: stored.nUpdatesByCourseLink ?? {},
    })

    const changedValues: Partial<ExtensionStorage> = {}
    if (courseData !== undefined) {
      changedValues.courseData = courseData
    }
    if (updateCounts !== undefined) {
      changedValues.nUpdatesByCourseLink = updateCounts
      changedValues.nUpdates = getTotalUpdateCount(updateCounts)
    }
    if (Object.keys(changedValues).length > 0) {
      await chrome.storage.local.set(changedValues)
    }
    return result
  })
}

/** Returns nothing when the count of the page is not stored or stays as it is. */
function getChangedUpdateCounts(
  updateCounts: UpdateCountByCourseLink,
  pageLink: string,
  updateCount: number
): UpdateCountByCourseLink | undefined {
  const isCounted = pageLink in updateCounts
  if (!isCounted || updateCounts[pageLink] === updateCount) {
    return undefined
  }
  return { ...updateCounts, [pageLink]: updateCount }
}

/** Stores what a scan found on a page and returns how its items are announced. */
export function storeScan(pageLink: string, scan: PageScan): Promise<TrackingResult> {
  return changeTracking(({ courseData, updateCounts }) => {
    const result = trackScan(courseData[pageLink], scan)
    return {
      result,
      courseData: { ...courseData, [pageLink]: result.data },
      updateCounts: getChangedUpdateCounts(updateCounts, pageLink, countUpdates(result)),
    }
  })
}

/**
 * Stores what was seen of a page and lowers its number of updates by those that are seen now.
 * The number is not counted again, because the listing of a download can be older than the
 * last scan. Resolves without a result when nothing is stored for the page.
 */
export function storeSeenMarking(
  pageLink: string,
  marking: SeenMarking
): Promise<CourseData | undefined> {
  return changeTracking(({ courseData, updateCounts }) => {
    const stored = courseData[pageLink]
    if (!stored) {
      return { result: undefined }
    }

    const { data, clearedUpdateCount } = trackSeenMarking(stored, marking)
    const updateCount = Math.max(0, (updateCounts[pageLink] ?? 0) - clearedUpdateCount)
    return {
      result: data,
      courseData: { ...courseData, [pageLink]: data },
      updateCounts: getChangedUpdateCounts(updateCounts, pageLink, updateCount),
    }
  })
}

/**
 * Makes the given courses the ones whose updates are counted. A course that is already counted
 * keeps its number, which only a scan or a marking of that course changes.
 */
export function countUpdatesOfCourses(courseLinks: string[]): Promise<void> {
  return changeTracking(({ updateCounts }) => {
    const countedLinks = Object.keys(updateCounts)
    const areCoursesCounted =
      countedLinks.length === courseLinks.length &&
      courseLinks.every((courseLink) => courseLink in updateCounts)
    if (areCoursesCounted) {
      return { result: undefined }
    }

    const counts = courseLinks.map((courseLink) => [courseLink, updateCounts[courseLink] ?? 0])
    return { result: undefined, updateCounts: Object.fromEntries(counts) }
  })
}

function answer(request: TrackingRequest): Promise<TrackingResponse["result"]> {
  switch (request.operation) {
    case TRACKING_OPERATION.SCAN:
      return storeScan(request.pageLink, request.scan)
    case TRACKING_OPERATION.MARK_AS_SEEN:
      return storeSeenMarking(request.pageLink, request.marking)
    case TRACKING_OPERATION.COUNT_COURSES:
      return countUpdatesOfCourses(request.courseLinks)
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== TRACKING_PORT) {
    return
  }

  port.onMessage.addListener(async (request: TrackingRequest) => {
    let response: TrackingResponse
    try {
      response = { result: await answer(request) }
    } catch (err) {
      logger.error(err)
      response = { error: err instanceof Error ? err.message : String(err) }
    }

    try {
      port.postMessage(response)
    } catch (err) {
      // The page was closed while the change was stored
      logger.debug(err)
    }
  })
})

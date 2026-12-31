import { CourseData, ExtensionStorage, UpdateCountByCourseLink } from "types"
import logger from "@shared/logger"
import {
  PageScan,
  SeenMarking,
  TrackingResult,
  countStoredUpdates,
  trackFoundRevision,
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

/**
 * Counts the updates of a page again from what is stored for it. Returns nothing when the page
 * is not one of the counted courses, or when its number stays as it is.
 */
function getChangedUpdateCounts(
  updateCounts: UpdateCountByCourseLink,
  pageLink: string,
  pageData: CourseData
): UpdateCountByCourseLink | undefined {
  const updateCount = countStoredUpdates(pageData)
  const isCounted = pageLink in updateCounts
  if (!isCounted || updateCount === undefined || updateCounts[pageLink] === updateCount) {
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
      updateCounts: getChangedUpdateCounts(updateCounts, pageLink, result.data),
    }
  })
}

/** Stores what was seen of a page. Resolves without a result when nothing is stored for it. */
export function storeSeenMarking(
  pageLink: string,
  marking: SeenMarking
): Promise<CourseData | undefined> {
  return changeTracking(({ courseData, updateCounts }) => {
    const stored = courseData[pageLink]
    if (!stored) {
      return { result: undefined }
    }

    const data = trackSeenMarking(stored, marking)
    return {
      result: data,
      courseData: { ...courseData, [pageLink]: data },
      updateCounts: getChangedUpdateCounts(updateCounts, pageLink, data),
    }
  })
}

/** Tells what was stored as the revision to be seen of a file whose found one was not stored. */
export class FoundRevisionNotStoredError extends Error {
  constructor(
    cause: unknown,
    readonly unseenRevisionBefore: string | null
  ) {
    super(cause instanceof Error ? cause.message : String(cause))
  }
}

/** Stores the revision of a file that the downloader has found on Moodle. */
export async function storeFoundRevision(
  pageLink: string,
  href: string,
  lastModified: string
): Promise<void> {
  let unseenRevisionBefore: string | null = null
  try {
    await changeTracking(({ courseData, updateCounts }) => {
      const stored = courseData[pageLink]
      if (!stored) {
        return { result: undefined }
      }

      unseenRevisionBefore = stored.unseenRevisions?.[href] ?? null
      const data = trackFoundRevision(stored, href, lastModified)
      return {
        result: undefined,
        courseData: { ...courseData, [pageLink]: data },
        updateCounts: getChangedUpdateCounts(updateCounts, pageLink, data),
      }
    })
  } catch (err) {
    throw new FoundRevisionNotStoredError(err, unseenRevisionBefore)
  }
}

/**
 * Makes the given courses the ones whose updates are counted, once a scan could read Moodle.
 * Each number is counted from what is stored for the course. A course whose stored data does
 * not tell it keeps the number it had, and is not counted when it had none.
 */
export function countUpdatesOfCourses(courseLinks: string[]): Promise<void> {
  return changeTracking(({ courseData, updateCounts }) => {
    const counts: UpdateCountByCourseLink = {}
    for (const courseLink of courseLinks) {
      const pageData = courseData[courseLink]
      const updateCount = (pageData && countStoredUpdates(pageData)) ?? updateCounts[courseLink]
      if (updateCount !== undefined) {
        counts[courseLink] = updateCount
      }
    }
    return { result: undefined, updateCounts: counts }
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

import { CourseData, ExtensionStorage } from "types"
import logger from "@shared/logger"
import { loadOptions } from "@shared/options"
import { storeUpdateCountOfPage } from "@shared/updateCounts"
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

// The data of all pages is one storage entry, so a change has to read it, change it and write
// it back before the next change reads it
let previousChange: Promise<unknown> = Promise.resolve()

/** Runs a change of the tracking data after all changes that were asked for earlier. */
export function changeTrackingData<T>(change: () => Promise<T>): Promise<T> {
  const result = previousChange.then(change)
  previousChange = result.catch(() => {})
  return result
}

async function readPageData(pageLink: string): Promise<CourseData | undefined> {
  const { courseData } = (await chrome.storage.local.get("courseData")) as ExtensionStorage
  return courseData?.[pageLink]
}

async function writePageData(pageLink: string, data: CourseData): Promise<void> {
  const { courseData } = (await chrome.storage.local.get("courseData")) as ExtensionStorage
  await chrome.storage.local.set({
    courseData: { ...courseData, [pageLink]: data },
  } satisfies Partial<ExtensionStorage>)
}

/** Stores what a scan found on a page and returns how its items are announced. */
export function storeScan(pageLink: string, scan: PageScan): Promise<TrackingResult> {
  return changeTrackingData(async () => {
    const result = trackScan(await readPageData(pageLink), scan)
    await writePageData(pageLink, result.data)
    return result
  })
}

/**
 * Stores what was seen of a page, together with the number of updates that are left on it.
 * Resolves without a result when nothing is stored for the page.
 */
export function storeSeenMarking(
  pageLink: string,
  marking: SeenMarking
): Promise<TrackingResult | undefined> {
  return changeTrackingData(async () => {
    const stored = await readPageData(pageLink)
    if (!stored) {
      return undefined
    }

    const result = trackSeenMarking(stored, marking, await loadOptions())
    await writePageData(pageLink, result.data)
    await storeUpdateCountOfPage(pageLink, countUpdates(result))
    return result
  })
}

function answer(request: TrackingRequest): Promise<TrackingResult | undefined> {
  if (request.operation === TRACKING_OPERATION.SCAN) {
    return storeScan(request.pageLink, request.scan)
  }
  return storeSeenMarking(request.pageLink, request.marking)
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

import type { CourseData } from "types"
import type { PageScan, SeenMarking, TrackingResult } from "./tracking"

/** The connection on which pages ask the background script to change the tracking data. */
export const TRACKING_PORT = "TRACKING"

export const TRACKING_OPERATION = {
  SCAN: "SCAN",
  MARK_AS_SEEN: "MARK_AS_SEEN",
  COUNT_COURSES: "COUNT_COURSES",
} as const

export interface ScanRequest {
  operation: typeof TRACKING_OPERATION.SCAN
  pageLink: string
  scan: PageScan
}

export interface SeenMarkingRequest {
  operation: typeof TRACKING_OPERATION.MARK_AS_SEEN
  pageLink: string
  marking: SeenMarking
}

export interface CountCoursesRequest {
  operation: typeof TRACKING_OPERATION.COUNT_COURSES
  courseLinks: string[]
}

export type TrackingRequest = ScanRequest | SeenMarkingRequest | CountCoursesRequest

/** Without a result when nothing is stored for the page that is to be marked as seen. */
export interface TrackingResponse {
  result?: TrackingResult | CourseData | void
  error?: string
}

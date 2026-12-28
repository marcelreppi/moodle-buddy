import { getUpdatesBadgeText } from "./badge"
import {
  EventMessage,
  LogMessage,
  SetBadgeMessage,
  LogPayloadData,
  PageDataMessage,
  PagePayloadData,
  SupportedPage,
  DashboardCourseData,
} from "types"

import { getMoodleDiagnostics } from "./moodleDiagnostics"
import { COMMANDS } from "./constants"
import logger from "./logger"
import { getPageStructureKey, needsPageSample } from "./pageSamples"
import { createPageSkeleton } from "./pageSkeleton"
import { storeUpdateCountOfPage, storeUpdateCounts } from "./updateCounts"
import { browserName } from "detect-browser"
import MoodlePage from "@/models/MoodlePage"
import { countUpdates } from "../tracking/tracking"

// The logger needs these too and must not import this file, which imports the logger
export { isDebug, isDev } from "./environment"

export function sendEvent(
  event: string,
  saveURL = true,
  eventData: Record<string, unknown> = {}
): void {
  chrome.runtime.sendMessage({
    command: COMMANDS.EVENT,
    event,
    saveURL,
    eventData,
  } satisfies EventMessage)
}

export function sendLog(logData: LogPayloadData, page = document): void {
  chrome.runtime.sendMessage({
    command: COMMANDS.LOG,
    logData: { ...logData, ...getMoodleDiagnostics(page) },
  } satisfies LogMessage)

  if (logData.page) {
    sendPageData(logData.page)
  }
}

/** Sends how the page is built, without its texts, file names and IDs. */
export function sendPageData(page: SupportedPage, structureKey?: string): void {
  try {
    const pageData: PagePayloadData = { page, ...createPageSkeleton(document, location.href) }
    chrome.runtime.sendMessage({
      command: COMMANDS.PAGE_DATA,
      pageData,
      structureKey,
    } satisfies PageDataMessage)
  } catch (error) {
    logger.error(error)
  }
}

export async function sendPageSample(page: SupportedPage): Promise<void> {
  const structureKey = getPageStructureKey(document, location.origin, page)
  if (await needsPageSample(structureKey)) {
    sendPageData(page, structureKey)
  }
}

export async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true })
  return tabs?.shift()
}

export const isFirefox = browserName(navigator?.userAgent) === "firefox"

export function getUpdatesFromCourses(courses: MoodlePage[]): number {
  return courses.reduce((sum, course) => sum + countUpdates(course), 0)
}

export function showUpdatesOnTabBadge(courses: MoodlePage[]) {
  const text = getUpdatesBadgeText(getUpdatesFromCourses(courses))
  chrome.runtime.sendMessage({
    command: COMMANDS.SET_BADGE,
    text,
    global: false,
  } satisfies SetBadgeMessage)
}

export async function updateIconFromCourses(courses: MoodlePage[]) {
  const updateCounts = courses.map((course) => [course.link, countUpdates(course)])
  await storeUpdateCounts(Object.fromEntries(updateCounts))
  showUpdatesOnTabBadge(courses)
}

export async function updateIconFromPage(page: MoodlePage) {
  await storeUpdateCountOfPage(page.link, countUpdates(page))
  showUpdatesOnTabBadge([page])
}

export function getCourseDownloadId(command: string, course: MoodlePage | DashboardCourseData) {
  return `${command}_${course.link}`
}

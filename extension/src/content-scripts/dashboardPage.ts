import {
  DashboardDownloadCourseMessage,
  DashboardScanResultMessage,
  DownloadMarkedAsSeenMessage,
  DownloadMessage,
  MarkAsSeenMessage,
  Message,
  SupportedPage,
  ScanInProgressMessage,
  ExtensionOptions,
  ExtensionStorage,
  DashboardUpdateCourseMessage,
  DashboardCourseData,
  Resource,
} from "types"
import { checkForMoodle } from "@shared/parser"
import { showUpdatesOnTabBadge, sendLog, isDebug, getCourseDownloadId } from "@shared/helpers"
import CoursePage from "../models/CoursePage"
import { getURLRegex } from "@shared/regexHelpers"
import { replaceFilesWithFolderArchives } from "@shared/folderArchive"
import { getMoodleDiagnostics } from "@shared/moodleDiagnostics"
import logger from "@shared/logger"
import { COMMANDS } from "@shared/constants"
import { loadOptions } from "@shared/options"
import { TrackingRequestError, countUpdatesOfCourses } from "../tracking/pageStorage"
import { hasUpdate } from "../tracking/tracking"

const PAGE_TYPE = "dashboard" satisfies SupportedPage
const COURSE_LINK_SEARCH_ROOT = "#region-main"

let error = false
// A scan that ended early, e.g. because the background script was restarted, is repeated
let isScanInterrupted = false
let scanInProgress = true
let scanTotal = 0
let scanCompleted = 0
let courses: CoursePage[] = []
let lastOverviewSettings = ""

function getSerializedOverviewSettings(): string {
  const settingsDiv: HTMLElement | null = document.querySelector("[data-region='courses-view']")
  if (settingsDiv) {
    return JSON.stringify(settingsDiv.dataset)
  }

  return ""
}

function hasHiddenParent(element: HTMLElement): boolean {
  if (element.tagName === "HTML") return false
  if (getComputedStyle(element).display === "none" || element.hidden) return true
  return element.parentElement !== null && hasHiddenParent(element.parentElement)
}

function findVisibleCourseLinks(): string[] {
  const searchRoot = document.querySelector(COURSE_LINK_SEARCH_ROOT)
  if (!searchRoot) {
    return []
  }

  const coursePageRegex = getURLRegex("course")
  return Array.from(searchRoot.querySelectorAll("a"))
    .filter((n) => n.href.match(coursePageRegex) && !hasHiddenParent(n))
    .map((n) => n.href)
}

function sendScanProgress() {
  chrome.runtime.sendMessage({
    command: COMMANDS.SCAN_IN_PROGRESS,
    completed: scanCompleted,
    total: scanTotal,
  } satisfies ScanInProgressMessage)
}

function courseToDashboardCourseData(course: CoursePage): DashboardCourseData {
  return {
    name: course.name,
    link: course.link,
    isNew: course.isFirstScan,
    resources: course.resources,
    activities: course.activities,
  } satisfies DashboardCourseData
}

/** Tells the popup that a course was scanned again, e.g. after its files were downloaded. */
function sendCourseUpdate(course: CoursePage, isAfterDownload = false) {
  chrome.runtime.sendMessage({
    command: COMMANDS.DASHBOARD_UPDATE_COURSE,
    course: courseToDashboardCourseData(course),
    isAfterDownload,
  } satisfies DashboardUpdateCourseMessage)
}

function sendScanResults() {
  chrome.runtime.sendMessage({
    command: COMMANDS.SCAN_RESULT,
    courses: courses.map(courseToDashboardCourseData),
  } satisfies DashboardScanResultMessage)
}

async function scanOverview(retry = 0) {
  try {
    const maxRetries = 2
    error = false
    isScanInterrupted = false
    scanInProgress = true
    scanTotal = 0
    scanCompleted = 0
    courses = []

    const options = await loadOptions()

    sendScanProgress()

    // Sleep some time to wait for full page load
    await new Promise((resolve) => setTimeout(resolve, 2000))

    lastOverviewSettings = getSerializedOverviewSettings()

    let courseLinks = findVisibleCourseLinks()

    if (courseLinks.length === 0) {
      // No courses found
      if (retry < maxRetries) {
        // Retry once more because maybe the page was not fully loaded
        logger.info("No course found in dashboard. Retrying once more...")
        scanOverview(retry + 1)
        return
      }
    } else {
      // Remove duplicates
      courseLinks = Array.from(new Set(courseLinks))
      // Apply maxCoursesOnDashboardPage option
      courseLinks = courseLinks.slice(0, options.maxCoursesOnDashboardPage)

      scanTotal = courseLinks.length

      if (isDebug) {
        logger.debug(courseLinks)
        return
      }

      const domParser = new DOMParser()
      const failedCourseLinks: string[] = []
      for (const link of courseLinks) {
        let courseDocument = document
        try {
          const res = await fetch(link)

          if (link !== res.url) {
            // Skipping unexpected resolved link because sometimes there can be a redirect to other Moodle pages
            continue
          }

          const resBody = await res.text()
          courseDocument = domParser.parseFromString(resBody, "text/html")

          const course = new CoursePage(link, courseDocument, options)
          await course.scan()
          courses.push(course)
          scanCompleted++
        } catch (err) {
          // Not a failure of the course: the whole scan is repeated at the next request
          if (err instanceof TrackingRequestError) {
            throw err
          }
          scanTotal--
          failedCourseLinks.push(link)
          logger.error(err)
          sendLog({ errorMessage: err.message, url: link, page: PAGE_TYPE }, courseDocument)
        }
        sendScanProgress()
      }

      // One failing course must not hide the courses that could be scanned
      error = failedCourseLinks.length > 0 && courses.length === 0

      chrome.storage.local.set({
        overviewCourseLinks: courses.map((c) => c.link),
      } satisfies Partial<ExtensionStorage>)

      // A course that could not be read this time keeps its number of updates
      const scannedCourseLinks = courses.map((course) => course.link)
      await countUpdatesOfCourses([...scannedCourseLinks, ...failedCourseLinks])
      showUpdatesOnTabBadge(courses)
    }

    scanInProgress = false
    sendScanResults()
  } catch (err) {
    scanInProgress = false
    isScanInterrupted = true
    logger.error(err)
    sendLog({ errorMessage: err.message, url: location.href, page: PAGE_TYPE })
    chrome.runtime.sendMessage({ command: COMMANDS.ERROR_VIEW } satisfies Message)
  }
}

const isMoodlePage = checkForMoodle()

if (isMoodlePage) {
  scanOverview()
}

function getCourseByLink(link: string): CoursePage {
  const course = courses.find((c) => c.link === link)
  if (!course) {
    throw new Error(`Course with link ${link} is undefined`)
  }
  return course
}

async function markAsSeenAndRescan(course: CoursePage) {
  await course.updateStoredResources()
  await course.updateStoredActivities()
  await course.scan()
  showUpdatesOnTabBadge(courses)
}

type ResourceSelection = (course: CoursePage) => Resource[]

function getNewAndUpdatedResources(course: CoursePage): Resource[] {
  return course.resources.filter((r) => r.isNew || r.isUpdated)
}

function getAllResources(course: CoursePage): Resource[] {
  return course.resources
}

function sendDownload(
  command: DashboardDownloadCourseMessage["command"],
  course: CoursePage,
  selectedResources: Resource[],
  options: ExtensionOptions
) {
  chrome.runtime.sendMessage({
    command: COMMANDS.DOWNLOAD,
    diagnostics: getMoodleDiagnostics(course.HTMLDocument),
    id: getCourseDownloadId(command, course),
    courseLink: course.link,
    courseName: course.name,
    courseShortcut: course.shortcut,
    resources: replaceFilesWithFolderArchives(course.resources, selectedResources),
    options,
    seenAfterDownload: {
      items: { resources: course.resources, activities: course.activities },
      seenActivityHrefs: course.activities.filter(hasUpdate).map((activity) => activity.href),
      detectFileUpdates: course.options.detectFileUpdates,
    },
  } satisfies DownloadMessage)
}

async function download(
  { command, link }: DashboardDownloadCourseMessage,
  getSelectedResources: ResourceSelection
) {
  const course = getCourseByLink(link)
  const options = await loadOptions()

  sendDownload(command, course, getSelectedResources(course), options)
}

async function showWhatDownloadMarkedAsSeen({ pageLink }: DownloadMarkedAsSeenMessage) {
  const course = courses.find((c) => c.link === pageLink)
  if (course === undefined) {
    return
  }

  await course.showStoredTracking()
  showUpdatesOnTabBadge(courses)
  sendCourseUpdate(course, true)
}

chrome.runtime.onMessage.addListener(async (message: Message) => {
  const { command } = message
  if (command === COMMANDS.INIT_SCAN) {
    if (isScanInterrupted) {
      scanOverview()
      return
    }

    if (error) {
      chrome.runtime.sendMessage({
        command: COMMANDS.ERROR_VIEW,
      } satisfies Message)
      return
    }

    if (scanInProgress) {
      sendScanProgress()
    } else {
      const currentOverviewSettings = getSerializedOverviewSettings()

      if (currentOverviewSettings !== lastOverviewSettings) {
        // User has modified the overview -> Repeat the scan
        lastOverviewSettings = currentOverviewSettings
        scanOverview()
        return
      }

      if (courses.length === 0) {
        logger.info("empty dashboard")
      }

      sendScanResults()
    }
    return
  }

  if (command === COMMANDS.MARK_AS_SEEN) {
    const { link } = message as MarkAsSeenMessage
    const course = courses.find((c) => c.link === link)

    if (course === undefined) {
      logger.error({ message }, `Course with link ${link} is undefined. Failed to process message.`)
      return
    }

    await markAsSeenAndRescan(course)
  }

  if (command === COMMANDS.DASHBOARD_DOWNLOAD_NEW) {
    const downloadMessage = message as DashboardDownloadCourseMessage
    await download(downloadMessage, getNewAndUpdatedResources)
  }

  if (command === COMMANDS.DOWNLOAD_MARKED_AS_SEEN) {
    await showWhatDownloadMarkedAsSeen(message as DownloadMarkedAsSeenMessage)
  }

  if (command === COMMANDS.ENSURE_CORRECT_BADGE) {
    showUpdatesOnTabBadge(courses)
  }

  if (command === COMMANDS.DASHBOARD_DOWNLOAD_COURSE) {
    const downloadMessage = message as DashboardDownloadCourseMessage
    await download(downloadMessage, getAllResources)
  }
})

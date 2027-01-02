import pLimit from "p-limit"
import { clearUpdates } from "@shared/resourceHelpers"
import {
  DashboardDownloadCourseMessage,
  DashboardScanResultMessage,
  DownloadMessage,
  DownloadFinishedMessage,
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
import {
  updateIconFromCourses,
  showUpdatesOnTabBadge,
  sendLog,
  isDebug,
  getCourseDownloadId,
} from "@shared/helpers"
import CoursePage from "../models/CoursePage"
import { getURLRegex } from "@shared/regexHelpers"
import { replaceFilesWithFolderArchives } from "@shared/folderArchive"
import { getMoodleDiagnostics } from "@shared/moodleDiagnostics"
import logger from "@shared/logger"
import { COMMANDS } from "@shared/constants"
import { loadOptions } from "@shared/options"

const PAGE_TYPE = "dashboard" satisfies SupportedPage
const COURSE_LINK_SEARCH_ROOT = "#region-main"
const COURSES_VIEW_SELECTOR = "[data-region='courses-view']"
const OVERVIEW_LOADING_PLACEHOLDER_SELECTOR =
  "[data-region='courses-view'] [data-region='loading-placeholder-content']"
const COURSE_LINK_WAIT_TIMEOUT_MS = 6000
const MAX_CONCURRENT_COURSE_SCANS = 4
const MAX_RESCAN_PASSES = 3
const OBSERVED_VISIBILITY_ATTRIBUTES = ["hidden", "style", "class"]

type CourseScanOutcome =
  { status: "scanned"; course: CoursePage } | { status: "skipped" } | { status: "failed" }

let error = false
let scanInProgress = true
let scanTotal = 0
let scanCompleted = 0
let courses: CoursePage[] = []
let lastOverviewSettings = ""
let lastVisibleCourseLinks = ""

function getSerializedVisibleCourseLinks(links: string[]): string {
  return JSON.stringify(Array.from(new Set(links)))
}

function getSerializedOverviewSettings(): string {
  const settingsDiv: HTMLElement | null = document.querySelector(COURSES_VIEW_SELECTOR)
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

function isCourseOverviewLoading(): boolean {
  const loadingPlaceholder = document.querySelector<HTMLElement>(
    OVERVIEW_LOADING_PLACEHOLDER_SELECTOR
  )
  if (loadingPlaceholder === null) {
    return false
  }

  return !hasHiddenParent(loadingPlaceholder)
}

function getReadyCourseLinks(): string[] {
  if (isCourseOverviewLoading()) {
    return []
  }

  return findVisibleCourseLinks()
}

function waitForVisibleCourseLinks(): Promise<string[]> {
  const readyLinks = getReadyCourseLinks()
  if (readyLinks.length > 0) {
    return Promise.resolve(readyLinks)
  }

  const observeRoot =
    document.querySelector(COURSE_LINK_SEARCH_ROOT) ?? document.body ?? document.documentElement
  const canObserveDom = observeRoot !== null && typeof MutationObserver !== "undefined"

  return new Promise((resolve) => {
    let isSettled = false
    let observer: MutationObserver | undefined

    const finish = (links: string[]) => {
      if (isSettled) {
        return
      }

      isSettled = true
      clearTimeout(timeoutId)
      observer?.disconnect()
      resolve(links)
    }

    const timeoutId = setTimeout(() => {
      finish(findVisibleCourseLinks())
    }, COURSE_LINK_WAIT_TIMEOUT_MS)

    if (!canObserveDom) {
      return
    }

    observer = new MutationObserver(() => {
      const currentReadyLinks = getReadyCourseLinks()
      if (currentReadyLinks.length > 0) {
        finish(currentReadyLinks)
      }
    })

    observer.observe(observeRoot, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: OBSERVED_VISIBILITY_ATTRIBUTES,
    })
  })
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

function sendScanResults() {
  chrome.runtime.sendMessage({
    command: COMMANDS.SCAN_RESULT,
    courses: courses.map(courseToDashboardCourseData),
  } satisfies DashboardScanResultMessage)
}

async function scanCourseLink(
  link: string,
  options: ExtensionOptions,
  domParser: DOMParser
): Promise<CourseScanOutcome> {
  let courseDocument = document
  try {
    const res = await fetch(link)
    const wasRedirected = link !== res.url
    if (wasRedirected) {
      // Skipping unexpected resolved link because sometimes there can be a redirect to other Moodle pages
      scanTotal--
      sendScanProgress()
      return { status: "skipped" }
    }

    const resBody = await res.text()
    courseDocument = domParser.parseFromString(resBody, "text/html")

    const course = new CoursePage(link, courseDocument, options)
    await course.scan()
    scanCompleted++
    sendScanProgress()
    return { status: "scanned", course }
  } catch (err) {
    scanTotal--
    logger.error(err)
    sendLog({ errorMessage: err.message, url: link, page: PAGE_TYPE }, courseDocument)
    sendScanProgress()
    return { status: "failed" }
  }
}

function hasDashboardChanged(): boolean {
  const currentOverviewSettings = getSerializedOverviewSettings()
  const currentVisibleCourseLinks = getSerializedVisibleCourseLinks(findVisibleCourseLinks())
  return (
    currentOverviewSettings !== lastOverviewSettings ||
    currentVisibleCourseLinks !== lastVisibleCourseLinks
  )
}

async function scanOverview(pass = 0, scannedCoursesByLink = new Map<string, CoursePage>()) {
  try {
    error = false
    scanInProgress = true
    scanTotal = 0
    scanCompleted = 0
    courses = []

    sendScanProgress()

    const options = await loadOptions()
    const visibleCourseLinks = await waitForVisibleCourseLinks()
    const wasOverviewStillLoading = isCourseOverviewLoading()
    lastOverviewSettings = getSerializedOverviewSettings()
    lastVisibleCourseLinks = getSerializedVisibleCourseLinks(visibleCourseLinks)

    const courseLinks = Array.from(new Set(visibleCourseLinks)).slice(
      0,
      options.maxCoursesOnDashboardPage
    )

    if (courseLinks.length > 0) {
      scanTotal = courseLinks.length

      if (isDebug) {
        logger.debug(courseLinks)
        return
      }

      sendScanProgress()

      const domParser = new DOMParser()
      const limit = pLimit(MAX_CONCURRENT_COURSE_SCANS)
      const scanOutcomes = await Promise.all(
        courseLinks.map((link) => {
          const alreadyScannedCourse = scannedCoursesByLink.get(link)
          if (alreadyScannedCourse !== undefined) {
            scanCompleted++
            sendScanProgress()
            return Promise.resolve<CourseScanOutcome>({
              status: "scanned",
              course: alreadyScannedCourse,
            })
          }
          return limit(() => scanCourseLink(link, options, domParser))
        })
      )

      for (const outcome of scanOutcomes) {
        if (outcome.status === "scanned") {
          scannedCoursesByLink.set(outcome.course.link, outcome.course)
        }
      }

      const needsAnotherPass = () => {
        const startedLoadingDuringScan = !wasOverviewStillLoading && isCourseOverviewLoading()
        return pass < MAX_RESCAN_PASSES && (startedLoadingDuringScan || hasDashboardChanged())
      }

      if (needsAnotherPass()) {
        await scanOverview(pass + 1, scannedCoursesByLink)
        return
      }

      courses = scanOutcomes
        .filter(
          (outcome): outcome is Extract<CourseScanOutcome, { status: "scanned" }> =>
            outcome.status === "scanned"
        )
        .map((outcome) => outcome.course)

      const failedCourseCount = scanOutcomes.filter((outcome) => outcome.status === "failed").length

      // One failing course must not hide the courses that could be scanned
      error = failedCourseCount > 0 && courses.length === 0

      try {
        await chrome.storage.local.set({
          overviewCourseLinks: courses.map((c) => c.link),
        } satisfies Partial<ExtensionStorage>)
      } catch (storageError) {
        logger.error(storageError)
      }

      if (needsAnotherPass()) {
        await scanOverview(pass + 1, scannedCoursesByLink)
        return
      }

      updateIconFromCourses(courses)
    }

    scanInProgress = false
    sendScanResults()
  } catch (err) {
    error = true
    scanInProgress = false
    logger.error(err)
    sendLog({ errorMessage: err.message, url: location.href, page: PAGE_TYPE })
    chrome.runtime.sendMessage({
      command: COMMANDS.ERROR_VIEW,
    } satisfies Message)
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
    listedResources: course.resources,
    resources: replaceFilesWithFolderArchives(course.resources, selectedResources),
    options,
  } satisfies DownloadMessage)
}

async function downloadCourse(
  { command, link }: DashboardDownloadCourseMessage,
  getSelectedResources: ResourceSelection
) {
  const course = getCourseByLink(link)
  const options = await loadOptions()
  const selectedResources = getSelectedResources(course)

  if (course.activities.some((activity) => activity.isNew || activity.isReappeared)) {
    try {
      await course.updateStoredActivities()
      clearUpdates(course.activities)
    } catch (error) {
      logger.error(error)
    }
  }
  sendDownload(command, course, selectedResources, options)
}

chrome.runtime.onMessage.addListener(async (message: Message) => {
  const { command } = message
  if (command === COMMANDS.INIT_SCAN) {
    if (scanInProgress) {
      sendScanProgress()
      return
    }

    if (hasDashboardChanged()) {
      // User modified the overview or more course cards finished rendering -> Repeat the scan
      lastOverviewSettings = getSerializedOverviewSettings()
      lastVisibleCourseLinks = getSerializedVisibleCourseLinks(findVisibleCourseLinks())
      scanOverview()
      return
    }

    if (error) {
      chrome.runtime.sendMessage({
        command: COMMANDS.ERROR_VIEW,
      } satisfies Message)
      return
    }

    if (courses.length === 0) {
      logger.info("empty dashboard")
    }

    sendScanResults()
    return
  }

  if (command === COMMANDS.MARK_AS_SEEN) {
    const { link } = message as MarkAsSeenMessage
    const course = courses.find((c) => c.link === link)

    if (course === undefined) {
      logger.error({ message }, `Course with link ${link} is undefined. Failed to process message.`)
      return
    }

    await course.updateStoredResources()
    await course.updateStoredActivities()
    await course.scan()
    updateIconFromCourses(courses)
  }

  if (command === COMMANDS.DOWNLOAD_FINISHED) {
    const { courseLink, savedHrefs } = message as DownloadFinishedMessage
    const course = courses.find((c) => c.link === courseLink)
    if (!course) return
    clearUpdates(course.resources, savedHrefs)
    showUpdatesOnTabBadge(courses)
    chrome.runtime.sendMessage({
      command: COMMANDS.DASHBOARD_UPDATE_COURSE,
      course: courseToDashboardCourseData(course),
    } satisfies DashboardUpdateCourseMessage)
  }

  if (command === COMMANDS.DASHBOARD_DOWNLOAD_NEW) {
    const downloadMessage = message as DashboardDownloadCourseMessage
    await downloadCourse(downloadMessage, getNewAndUpdatedResources)
  }

  if (command === COMMANDS.ENSURE_CORRECT_BADGE) {
    showUpdatesOnTabBadge(courses)
  }

  if (command === COMMANDS.DASHBOARD_DOWNLOAD_COURSE) {
    const downloadMessage = message as DashboardDownloadCourseMessage
    await downloadCourse(downloadMessage, getAllResources)
  }
})

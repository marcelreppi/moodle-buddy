import {
  CourseCrawlMessage,
  DashboardCourseData,
  DashboardDownloadCourseMessage,
  DownloadProgressMessage,
  Message,
  Resource,
} from "@types"
import { COMMANDS } from "@shared/constants"
import type { DownloadFailure } from "@shared/downloadFailure"
import { findScenario, MOODLE_URL, Scenario } from "./scenarios"

/**
 * Stands in for the browser, the content script and the downloader, so that the popup runs on a
 * plain web page of the design lab. Nothing is scanned or downloaded.
 */

type Listener = (message: Message) => void

const TAB_ID = 1
const SCAN_DELAY_MS = 350
const SCAN_STEP_MS = 120
const DOWNLOAD_STEP_MS = 280
const COURSE_UPDATE_DELAY_MS = 500
const FREEZE_QUERY_PARAMETER = "freezeAt"
const SCENARIO_QUERY_PARAMETER = "scenario"
const ACTION_MESSAGE_TYPE = "mb-lab-action"
const STUCK_SCAN_COMPLETED = 3

const query = new URLSearchParams(location.search)
const scenario: Scenario = findScenario(query.get(SCENARIO_QUERY_PARAMETER))
const freezeAt = Number(query.get(FREEZE_QUERY_PARAMETER) ?? Infinity)

const listeners: Listener[] = []
const storage: Record<string, unknown> = {
  options: scenario.options,
  nUpdates: scenario.nUpdates,
}
let downloadTimers: ReturnType<typeof setInterval>[] = []

function emit(message: Message, delay = 0) {
  setTimeout(() => listeners.forEach((listener) => listener(message)), delay)
}

function reportAction(description: string) {
  window.parent.postMessage({ type: ACTION_MESSAGE_TYPE, description }, "*")
}

function sendState() {
  emit({
    command: COMMANDS.STATE,
    state: {
      page: scenario.page,
      options: scenario.options,
      nUpdates: scenario.nUpdates,
      userHasRated: false,
      totalDownloadedFiles: scenario.totalDownloadedFiles,
      rateHintLevel: 1,
    },
  } as Message)
}

function sendScanProgress(completed: number, delay: number) {
  emit(
    { command: COMMANDS.SCAN_IN_PROGRESS, completed, total: scenario.courses.length } as Message,
    delay
  )
}

function sendDashboardScan() {
  const lastStep = scenario.staysScanning ? STUCK_SCAN_COMPLETED : scenario.courses.length
  for (let completed = 0; completed <= lastStep; completed++) {
    sendScanProgress(completed, completed * SCAN_STEP_MS)
  }
  if (scenario.staysScanning) return

  emit(
    { command: COMMANDS.SCAN_RESULT, courses: scenario.courses } as Message,
    scenario.courses.length * SCAN_STEP_MS
  )
}

function sendScanResult() {
  if (scenario.hasError) {
    emit({ command: COMMANDS.ERROR_VIEW }, SCAN_DELAY_MS)
    return
  }
  if (scenario.page === "dashboard") {
    sendDashboardScan()
    return
  }
  if (scenario.staysScanning) return

  emit(
    {
      command: COMMANDS.SCAN_RESULT,
      resources: scenario.resources,
      activities: scenario.activities,
      videoResources: scenario.videoResources,
      courseName: scenario.courseName,
      courseShortcut: scenario.courseShortcut,
    } as Message,
    SCAN_DELAY_MS
  )
}

interface FakeDownload {
  id: string
  courseLink: string
  courseName: string
  resources: Resource[]
}

function runDownload({ id, courseLink, courseName, resources }: FakeDownload) {
  const failures = [...scenario.failures]
  const succeeding = Math.max(0, resources.length - failures.length)
  let completed = 0
  let errors = 0

  function sendProgress(failure?: DownloadFailure) {
    const isDone = completed === succeeding && errors === failures.length
    emit({
      command: COMMANDS.DOWNLOAD_PROGRESS,
      id,
      courseLink,
      courseName,
      completed,
      total: succeeding + failures.length - errors,
      errors,
      isDone,
      loginRequired: scenario.loginRequired && errors === failures.length,
      failure,
    } as DownloadProgressMessage)

    if (isDone) {
      clearInterval(timer)
    }
  }

  function failNextFile() {
    errors++
    sendProgress(failures[errors - 1])
  }

  function completeNextFile() {
    completed++
    sendProgress()
  }

  const timer = setInterval(() => {
    const isFrozen = completed >= freezeAt
    if (isFrozen) return

    const hasStarted = completed >= 1
    const hasFailuresLeft = errors < failures.length
    if (hasStarted && hasFailuresLeft) {
      failNextFile()
      return
    }
    completeNextFile()
  }, DOWNLOAD_STEP_MS)
  downloadTimers.push(timer)
}

function findCourse(link: string): DashboardCourseData {
  return scenario.courses.find((course) => course.link === link) as DashboardCourseData
}

function markCourseAsSeen(course: DashboardCourseData, resources: Resource[]) {
  resources.forEach((resource) => (resource.isNew = false))
  course.activities.forEach((activity) => (activity.isNew = false))
  course.isNew = false
}

function downloadCourse({ command, link }: DashboardDownloadCourseMessage) {
  const course = findCourse(link)
  const isOnlyNew = command === COMMANDS.DASHBOARD_DOWNLOAD_NEW
  const resources = isOnlyNew ? course.resources.filter((r) => r.isNew) : course.resources

  runDownload({
    id: `${command}_${link}`,
    courseLink: link,
    courseName: course.name,
    resources,
  })
  markCourseAsSeen(course, resources)
  emit(
    { command: COMMANDS.DASHBOARD_UPDATE_COURSE, course: { ...course } } as Message,
    COURSE_UPDATE_DELAY_MS
  )
}

function cancelDownloads() {
  downloadTimers.forEach(clearInterval)
  downloadTimers = []
}

function onTabMessage(message: Message) {
  switch (message.command) {
    case COMMANDS.GET_STATE:
      if (!scenario.staysLoading) sendState()
      break
    case COMMANDS.INIT_SCAN:
      sendScanResult()
      break
    case COMMANDS.COURSE_CRAWL:
      runDownload({
        id: COMMANDS.COURSE_CRAWL,
        courseLink: `${MOODLE_URL}/course/view.php?id=1`,
        courseName: scenario.courseName,
        resources: (message as CourseCrawlMessage).selectedResources,
      })
      break
    case COMMANDS.DASHBOARD_DOWNLOAD_COURSE:
    case COMMANDS.DASHBOARD_DOWNLOAD_NEW:
      downloadCourse(message as DashboardDownloadCourseMessage)
      break
    default:
      break
  }
}

function onRuntimeMessage(message: Message) {
  if (message.command === COMMANDS.CANCEL_DOWNLOAD) {
    cancelDownloads()
  }
}

const tab = { id: TAB_ID, title: scenario.courseName, url: MOODLE_URL, status: "complete" }

const fakeChrome = {
  runtime: {
    onMessage: {
      addListener: (listener: Listener) => listeners.push(listener),
    },
    sendMessage: async (message: Message) => onRuntimeMessage(message),
    openOptionsPage: () => reportAction("Opens the options page"),
    getManifest: () => ({ version: "lab" }),
  },
  tabs: {
    query: async () => [tab],
    get: async () => tab,
    create: ({ url }: { url: string }) => reportAction(`Opens ${url}`),
    sendMessage: async (_tabId: number, message: Message) => {
      if (!scenario.hasContentScript) {
        throw new Error("No content script in this tab")
      }
      onTabMessage(message)
    },
  },
  storage: {
    local: {
      get: async () => ({ ...storage }),
      set: async (values: Record<string, unknown>) => {
        Object.assign(storage, values)
      },
    },
  },
  downloads: {
    showDefaultFolder: () => reportAction("Opens the downloads folder"),
  },
}

Object.assign(window, { chrome: fakeChrome })
window.close = () => {}

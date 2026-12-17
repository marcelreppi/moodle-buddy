import { computed, ref } from "vue"
import {
  DashboardCourseData,
  DashboardDownloadCourseMessage,
  DashboardScanResultMessage,
  DashboardUpdateCourseMessage,
  DownloadProgressMessage,
  MarkAsSeenMessage,
  Resource,
  ScanInProgressMessage,
} from "@types"
import { COMMANDS } from "@shared/constants"
import type { DownloadFailure } from "@shared/downloadFailure"
import { sendEvent } from "@shared/helpers"
import { onMessage, sendToActiveTab } from "./messaging"
import {
  DownloadProgress,
  DownloadResult,
  getPendingProgress,
  toDownloadProgress,
} from "./progress"

type CourseDownloadCommand =
  typeof COMMANDS.DASHBOARD_DOWNLOAD_COURSE | typeof COMMANDS.DASHBOARD_DOWNLOAD_NEW

export interface DashboardCourse {
  link: string
  name: string
  isFirstScan: boolean
  resources: Resource[]
  newResources: Resource[]
  newActivities: Resource[]
  updateCount: number
  hasUpdates: boolean
  download?: DownloadProgress
  result?: DownloadResult
}

export interface ScanProgress {
  completed: number
  total: number
}

interface CourseDownloadLog {
  failures: DownloadFailure[]
  loginRequired: boolean
}

function getNew<T extends Resource>(resources: T[]): T[] {
  return resources.filter((resource) => resource.isNew)
}

function countUpdates(course: DashboardCourseData): number {
  return getNew(course.resources).length + getNew(course.activities).length
}

function getEmptyLog(): CourseDownloadLog {
  return { failures: [], loginRequired: false }
}

/** Everything the dashboard shows and does, without any markup. */
export function useDashboard(designId: string) {
  const scannedCourses = ref<DashboardCourseData[]>()
  const scanProgress = ref<ScanProgress>({ completed: 0, total: 0 })

  const downloads = ref<Record<string, DownloadProgress>>({})
  const logs = ref<Record<string, CourseDownloadLog>>({})
  const results = ref<Record<string, DownloadResult>>({})
  const isQueueRunning = ref(false)
  const finishDownloadByLink = new Map<string, () => void>()

  const isScanning = computed(() => scannedCourses.value === undefined)

  function toDashboardCourse(course: DashboardCourseData): DashboardCourse {
    const newResources = getNew(course.resources)
    const newActivities = getNew(course.activities)
    const updateCount = newResources.length + newActivities.length
    return {
      link: course.link,
      name: course.name,
      isFirstScan: course.isNew,
      resources: course.resources,
      newResources,
      newActivities,
      updateCount,
      hasUpdates: updateCount > 0,
      download: downloads.value[course.link],
      result: results.value[course.link],
    }
  }

  const courses = computed(() => (scannedCourses.value ?? []).map(toDashboardCourse))
  const coursesWithUpdates = computed(() => courses.value.filter((course) => course.hasUpdates))
  const coursesWithNewResources = computed(() =>
    courses.value.filter((course) => course.newResources.length > 0)
  )
  const newResourceCount = computed(() =>
    courses.value.reduce((sum, course) => sum + course.newResources.length, 0)
  )
  const newActivityCount = computed(() =>
    courses.value.reduce((sum, course) => sum + course.newActivities.length, 0)
  )
  const isDownloading = computed(() => Object.keys(downloads.value).length > 0)

  function onScanResult({ courses: dashboardCourses }: DashboardScanResultMessage) {
    if (dashboardCourses.length === 0) {
      sendEvent("empty-dashboard", true)
    }
    // Sorted once, so that a course does not jump away under the cursor after its download
    scannedCourses.value = [...dashboardCourses].sort((a, b) => countUpdates(b) - countUpdates(a))
  }

  function onCourseUpdate({ course }: DashboardUpdateCourseMessage) {
    const courseIndex = scannedCourses.value?.findIndex((c) => c.link === course.link) ?? -1
    if (courseIndex !== -1) {
      scannedCourses.value?.splice(courseIndex, 1, course)
    }
  }

  function finishDownload(link: string, progress: DownloadProgress) {
    const log = logs.value[link] ?? getEmptyLog()
    results.value[link] = {
      completed: progress.completed,
      failed: progress.failed,
      failures: log.failures,
      loginRequired: log.loginRequired,
      wasCancelled: false,
    }
    delete downloads.value[link]
    finishDownloadByLink.get(link)?.()
    finishDownloadByLink.delete(link)
  }

  function onDownloadProgress(message: DownloadProgressMessage) {
    const { courseLink, failure, loginRequired } = message
    const log = logs.value[courseLink] ?? getEmptyLog()
    if (failure) {
      log.failures.push(failure)
    }
    if (loginRequired) {
      log.loginRequired = true
    }
    logs.value[courseLink] = log

    const progress = toDownloadProgress(message)
    downloads.value[courseLink] = progress
    if (message.isDone) {
      finishDownload(courseLink, progress)
    }
  }

  function startDownload(course: DashboardCourse, command: CourseDownloadCommand) {
    const expectedResources =
      command === COMMANDS.DASHBOARD_DOWNLOAD_NEW ? course.newResources : course.resources
    logs.value[course.link] = getEmptyLog()
    delete results.value[course.link]
    downloads.value[course.link] = getPendingProgress(expectedResources.length)

    sendToActiveTab({ command, link: course.link } satisfies DashboardDownloadCourseMessage)
  }

  function waitUntilDownloaded(course: DashboardCourse): Promise<void> {
    return new Promise((resolve) => finishDownloadByLink.set(course.link, resolve))
  }

  function downloadCourse(course: DashboardCourse) {
    sendEvent("dashboard-download-course-full", true, {
      numberOfFiles: course.resources.length,
      design: designId,
    })
    startDownload(course, COMMANDS.DASHBOARD_DOWNLOAD_COURSE)
  }

  function downloadNew(course: DashboardCourse) {
    sendEvent("download-dashboard-page", true, {
      numberOfFiles: course.newResources.length,
      design: designId,
    })
    startDownload(course, COMMANDS.DASHBOARD_DOWNLOAD_NEW)
  }

  // One course after the other, like the browser would be asked by a patient student
  async function downloadInTurn(queue: DashboardCourse[], command: CourseDownloadCommand) {
    if (isQueueRunning.value) return

    isQueueRunning.value = true
    queue.forEach((course) => {
      delete results.value[course.link]
      downloads.value[course.link] = getPendingProgress(course.resources.length)
    })
    for (const course of queue) {
      const isDownloaded = waitUntilDownloaded(course)
      startDownload(course, command)
      await isDownloaded
    }
    isQueueRunning.value = false
  }

  /** Downloads the chosen courses one after the other: only their new files or all of them. */
  function downloadCourses(chosenCourses: DashboardCourse[], onlyNew: boolean) {
    sendEvent("dashboard-download-courses", true, {
      numberOfCourses: chosenCourses.length,
      onlyNew,
      design: designId,
    })
    const command = onlyNew ? COMMANDS.DASHBOARD_DOWNLOAD_NEW : COMMANDS.DASHBOARD_DOWNLOAD_COURSE
    const hasFilesToDownload = (course: DashboardCourse) =>
      onlyNew ? course.newResources.length > 0 : course.resources.length > 0
    return downloadInTurn(chosenCourses.filter(hasFilesToDownload), command)
  }

  function downloadAll() {
    sendEvent("dashboard-download-all", true, { design: designId })
    const coursesWithResources = courses.value.filter((course) => course.resources.length > 0)
    return downloadInTurn(coursesWithResources, COMMANDS.DASHBOARD_DOWNLOAD_COURSE)
  }

  function downloadAllNew() {
    sendEvent("dashboard-download-all-new", true, {
      numberOfFiles: newResourceCount.value,
      design: designId,
    })
    return downloadInTurn(coursesWithNewResources.value, COMMANDS.DASHBOARD_DOWNLOAD_NEW)
  }

  function markAsSeen(course: DashboardCourse) {
    sendEvent("mark-as-seen-dashboard-page", true)
    const scannedCourse = scannedCourses.value?.find((c) => c.link === course.link)
    scannedCourse?.resources.forEach((resource) => (resource.isNew = false))
    scannedCourse?.activities.forEach((activity) => (activity.isNew = false))
    sendToActiveTab({
      command: COMMANDS.MARK_AS_SEEN,
      link: course.link,
    } satisfies MarkAsSeenMessage)
  }

  function markAllAsSeen() {
    coursesWithUpdates.value.forEach(markAsSeen)
  }

  function dismissResult(course: DashboardCourse) {
    delete results.value[course.link]
  }

  onMessage((message) => {
    if (message.command === COMMANDS.SCAN_IN_PROGRESS) {
      const { completed, total } = message as ScanInProgressMessage
      scanProgress.value = { completed, total }
    }
    if (message.command === COMMANDS.SCAN_RESULT) {
      onScanResult(message as DashboardScanResultMessage)
    }
    if (message.command === COMMANDS.DOWNLOAD_PROGRESS) {
      onDownloadProgress(message as DownloadProgressMessage)
    }
    if (message.command === COMMANDS.DASHBOARD_UPDATE_COURSE) {
      onCourseUpdate(message as DashboardUpdateCourseMessage)
    }
  })

  sendToActiveTab({ command: COMMANDS.INIT_SCAN })

  return {
    isScanning,
    scanProgress,
    courses,
    coursesWithUpdates,
    coursesWithNewResources,
    newResourceCount,
    newActivityCount,
    isDownloading,
    isQueueRunning,
    downloadCourse,
    downloadNew,
    downloadAll,
    downloadAllNew,
    downloadCourses,
    markAsSeen,
    markAllAsSeen,
    dismissResult,
  }
}

export type Dashboard = ReturnType<typeof useDashboard>

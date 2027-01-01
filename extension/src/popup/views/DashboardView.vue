<template>
  <div class="content-container">
    <div v-if="courses === undefined" class="text-center">
      <div>Scanning courses for updates...</div>
      <progress-bar ref="progressBar" action="scan" :cancelable="false"></progress-bar>
    </div>
    <div v-else-if="courses.length === 0" class="text-center">
      <div>No courses found</div>
    </div>
    <template v-else>
      <div class="flex flex-col items-center px-2 overflow-y-auto w-full max-h-80 scrollbar">
        <course-card
          v-for="course in courses"
          :key="course.link"
          :course="course"
          :download-state="downloadState[course.link]"
          :failures="getFailuresOfLink(course.link)"
          :login-required="isLoginRequired(course)"
          :cancelable="!downloadAllInProgress"
          @mark-as-seen="sortCoursesByNewestResourcesAndActivities"
          @start-download="onCourseDownloadStart"
          @cancel-download="onCourseDownloadCancel"
        />
      </div>
      <button
        class="btn btn-xs btn-primary w-1/2 mt-3"
        @click="onDownloadAll"
        :disabled="downloadAllInProgress"
      >
        Download all
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from "vue"
import { getCourseDownloadId, sendEvent } from "@shared/helpers"
import {
  DashboardCourseData,
  DashboardDownloadCourseMessage,
  DashboardUpdateCourseMessage,
  DashboardScanResultMessage,
  DownloadProgressMessage,
  Message,
  ScanInProgressMessage,
} from "@types"
import type { DownloadFailure } from "@shared/downloadFailure"
import CourseCard from "../components/CourseCard.vue"
import ProgressBar from "../components/ProgressBar.vue"
import { activeTab, sendToActiveTab } from "../state"
import logger from "@shared/logger"
import { COMMANDS } from "@shared/constants"
import { isFromOtherTab } from "../messageSender"
import { countUpdates } from "../../tracking/tracking"

const COMPLETED_DOWNLOAD_DISPLAY_MS = 2000
const CANCELLATION_SETTLE_TIMEOUT_MS = 5000

interface PendingCancellation {
  promise: Promise<void>
  resolve: () => void
  timeout: ReturnType<typeof setTimeout>
}

const courses = ref<DashboardCourseData[]>()

const progressBar = ref<InstanceType<typeof ProgressBar> | null>(null)

const downloadAllInProgress = ref(false)
// Stays after a download has ended, because the card of a course forgets its download
const coursesRequiringLogin = reactive(new Set<string>())
const failuresByCourseLink = ref<Record<string, DownloadFailure[]>>({})
let downloadState = reactive<Record<string, DownloadProgressMessage | undefined>>({})
const cancelledCourseLinks = new Set<string>()
const pendingCancellations = new Map<string, PendingCancellation>()
const clearStateTimeouts = new Map<string, ReturnType<typeof setTimeout>>()

function clearScheduledStateReset(courseLink: string) {
  const timeout = clearStateTimeouts.get(courseLink)
  if (timeout !== undefined) {
    clearTimeout(timeout)
    clearStateTimeouts.delete(courseLink)
  }
}

function resolvePendingCancellation(courseLink: string) {
  const pending = pendingCancellations.get(courseLink)
  if (pending === undefined) return

  clearTimeout(pending.timeout)
  pendingCancellations.delete(courseLink)
  pending.resolve()
}

async function waitForCancellationToFinish(courseLink: string) {
  const pending = pendingCancellations.get(courseLink)
  if (pending !== undefined) {
    await pending.promise
  }
}

async function onCourseDownloadStart({
  command,
  courseLink,
}: {
  command: DashboardDownloadCourseMessage["command"]
  courseLink: string
}) {
  clearScheduledStateReset(courseLink)
  await waitForCancellationToFinish(courseLink)
  cancelledCourseLinks.delete(courseLink)
  sendToActiveTab({
    command,
    link: courseLink,
  } satisfies DashboardDownloadCourseMessage)
}

function onCourseDownloadCancel(courseLink: string) {
  clearScheduledStateReset(courseLink)
  cancelledCourseLinks.add(courseLink)
  if (!pendingCancellations.has(courseLink)) {
    let resolve!: () => void
    const promise = new Promise<void>((res) => {
      resolve = res
    })
    const timeout = setTimeout(
      () => resolvePendingCancellation(courseLink),
      CANCELLATION_SETTLE_TIMEOUT_MS
    )
    pendingCancellations.set(courseLink, { promise, resolve, timeout })
  }
  downloadState[courseLink] = undefined
}

function getFailuresOfLink(courseLink: string): DownloadFailure[] {
  return failuresByCourseLink.value[courseLink] ?? []
}

function isLoginRequired(course: DashboardCourseData): boolean {
  return coursesRequiringLogin.has(course.link)
}

function rememberFailures(progress: DownloadProgressMessage) {
  const { courseLink, failure, loginRequired } = progress

  const isFirstMessageOfDownload = downloadState[courseLink] === undefined
  if (isFirstMessageOfDownload) {
    delete failuresByCourseLink.value[courseLink]
    coursesRequiringLogin.delete(courseLink)
  }

  if (failure) {
    failuresByCourseLink.value[courseLink] = [...getFailuresOfLink(courseLink), failure]
  }
  if (loginRequired) {
    coursesRequiringLogin.add(courseLink)
  }
}

const sortCoursesByNewestResourcesAndActivities = () => {
  courses.value?.sort((c1: DashboardCourseData, c2: DashboardCourseData) => {
    const c1Updates = countUpdates(c1)
    const c2Updates = countUpdates(c2)

    if (c1Updates > c2Updates) return -1
    if (c1Updates < c2Updates) return 1
    return 0
  })
}

function isDownloadDone(course: DashboardCourseData) {
  return downloadState[course.link]?.isDone
}

async function onDownloadAll() {
  if (!activeTab.value?.id) {
    logger.debug("Failed to get active tab id")
    return
  }

  if (!courses.value || courses.value.length === 0) {
    logger.debug("No courses found to download all")
    return
  }

  sendEvent("dashboard-download-all")

  downloadAllInProgress.value = true
  await Promise.all(courses.value.map((course) => waitForCancellationToFinish(course.link)))
  resetDownloadState(courses.value)
  await downloadCoursesOneByOne(activeTab.value.id, courses.value)

  setTimeout(() => {
    downloadAllInProgress.value = false
  }, COMPLETED_DOWNLOAD_DISPLAY_MS)
}

function resetDownloadState(coursesToDownload: DashboardCourseData[]) {
  downloadAllInProgress.value = true
  coursesRequiringLogin.clear()
  clearStateTimeouts.forEach((timeout) => clearTimeout(timeout))
  clearStateTimeouts.clear()
  failuresByCourseLink.value = {}
  Object.keys(downloadState).forEach((key) => {
    Object.assign(downloadState, { [key]: undefined })
  })
  coursesToDownload.forEach((course) => {
    const initialDownloadState: DownloadProgressMessage = {
      command: COMMANDS.DOWNLOAD_PROGRESS,
      id: getCourseDownloadId(COMMANDS.DASHBOARD_DOWNLOAD_COURSE, course),
      courseLink: course.link,
      courseName: course.name,
      errors: 0,
      total: course.resources.length,
      completed: 0,
      isDone: false,
      isPending: true,
    }
    Object.assign(downloadState, { [course.link]: initialDownloadState })
  })
}

async function downloadCoursesOneByOne(tabId: number, coursesToDownload: DashboardCourseData[]) {
  for (const course of coursesToDownload) {
    let courseDownloadState = downloadState[course.link]
    if (!courseDownloadState) {
      logger.error(`Failed to get download state for course ${course.name}`)
      continue
    }

    courseDownloadState.isPending = false
    cancelledCourseLinks.delete(course.link)
    Object.assign(downloadState, { [course.link]: courseDownloadState })

    chrome.tabs.sendMessage(tabId, {
      command: COMMANDS.DASHBOARD_DOWNLOAD_COURSE,
      link: course.link,
    } satisfies DashboardDownloadCourseMessage)

    while (!isDownloadDone(course)) {
      logger.debug(`Waiting for download to complete ${courseDownloadState.id}`)
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
    logger.info(`Download complete ${courseDownloadState.id}`)
  }
}

chrome.runtime.onMessage.addListener(async (message: Message, sender) => {
  const { command } = message
  if (command === COMMANDS.SCAN_IN_PROGRESS && !isFromOtherTab(sender)) {
    const { total, completed } = message as ScanInProgressMessage
    if (total !== 0) {
      progressBar.value?.setProgress(total, completed)
    } else {
      progressBar.value?.resetProgress()
    }
    return
  }

  if (command === COMMANDS.SCAN_RESULT && !isFromOtherTab(sender)) {
    const { courses: dashboardCourses } = message as DashboardScanResultMessage
    courses.value = dashboardCourses

    if (courses.value.length === 0) {
      sendEvent("empty-dashboard", true)
    }

    sortCoursesByNewestResourcesAndActivities()
  }

  if (command === COMMANDS.DOWNLOAD_PROGRESS) {
    const downloadProgressMessage = message as DownloadProgressMessage
    const { courseLink } = downloadProgressMessage
    if (cancelledCourseLinks.has(courseLink)) {
      if (downloadProgressMessage.isDone) {
        resolvePendingCancellation(courseLink)
      }
      return
    }
    if (downloadState[courseLink]?.isPending) {
      return
    }

    clearScheduledStateReset(courseLink)
    rememberFailures(downloadProgressMessage)
    downloadState[courseLink] = downloadProgressMessage

    if (downloadProgressMessage.isDone) {
      const timeout = setTimeout(() => {
        clearStateTimeouts.delete(courseLink)
        Object.assign(downloadState, {
          [courseLink]: undefined,
        })
      }, COMPLETED_DOWNLOAD_DISPLAY_MS)
      clearStateTimeouts.set(courseLink, timeout)
    }
  }

  if (command === COMMANDS.DASHBOARD_UPDATE_COURSE) {
    const { course } = message as DashboardUpdateCourseMessage
    if (!courses.value) {
      logger.debug(`Courses are undefined. Can't update course ${course.name}`)
      return
    }

    logger.debug(`Updating course ${course.name}`)
    const courseIndex = courses.value.findIndex((c) => c.link === course.link)
    if (courseIndex !== -1) {
      courses.value.splice(courseIndex, 1, course)
    }
  }
})

sendToActiveTab({
  command: COMMANDS.INIT_SCAN,
} satisfies Message)
</script>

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
        :disabled="disableDownloadAll"
      >
        Download all
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue"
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

const courses = ref<DashboardCourseData[]>()

const progressBar = ref<InstanceType<typeof ProgressBar> | null>(null)

const downloadAllInProgress = ref(false)
// Stays after a download has ended, because the card of a course forgets its download
const coursesRequiringLogin = reactive(new Set<string>())
const failuresByCourseLink = ref<Record<string, DownloadFailure[]>>({})
let downloadState = reactive<Record<string, DownloadProgressMessage | undefined>>({})
const activeDownloads = reactive(new Map<string, { id: string; requestId: string }>())
const ignoredRequestIds = new Set<string>()
const clearStateTimeouts = new Map<string, ReturnType<typeof setTimeout>>()

const hasActiveCourseDownload = computed(() => {
  const displayedCourses = courses.value ?? []
  return displayedCourses.some((course) => {
    const state = downloadState[course.link]
    const isRunningInCard = state !== undefined && !state.isDone
    return activeDownloads.has(course.link) || isRunningInCard
  })
})
const disableDownloadAll = computed(
  () => downloadAllInProgress.value || hasActiveCourseDownload.value
)

function createDownloadRequestId(): string {
  return crypto.randomUUID()
}

function clearScheduledStateReset(courseLink: string) {
  const timeout = clearStateTimeouts.get(courseLink)
  if (timeout !== undefined) {
    clearTimeout(timeout)
    clearStateTimeouts.delete(courseLink)
  }
}

function onCourseDownloadStart({
  command,
  courseLink,
}: {
  command: DashboardDownloadCourseMessage["command"]
  courseLink: string
}) {
  clearScheduledStateReset(courseLink)
  const course = courses.value?.find((c) => c.link === courseLink)
  const requestId = createDownloadRequestId()
  if (course !== undefined) {
    activeDownloads.set(courseLink, {
      id: getCourseDownloadId(command, course),
      requestId,
    })
  }
  sendToActiveTab({
    command,
    link: courseLink,
    requestId,
  } satisfies DashboardDownloadCourseMessage)
}

function onCourseDownloadCancel(courseLink: string) {
  clearScheduledStateReset(courseLink)
  const activeDownload = activeDownloads.get(courseLink)
  if (activeDownload !== undefined) {
    ignoredRequestIds.add(activeDownload.requestId)
  }
  const currentStateRequestId = downloadState[courseLink]?.requestId
  if (currentStateRequestId !== undefined) {
    ignoredRequestIds.add(currentStateRequestId)
  }
  activeDownloads.delete(courseLink)
  downloadState[courseLink] = undefined
}

function shouldIgnoreDownloadProgress(progress: DownloadProgressMessage): boolean {
  if (progress.isCancelled) {
    return true
  }
  if (progress.requestId !== undefined && ignoredRequestIds.has(progress.requestId)) {
    return true
  }
  const activeDownload = activeDownloads.get(progress.courseLink)
  if (activeDownload !== undefined && progress.id !== activeDownload.id) {
    return true
  }
  return Boolean(downloadState[progress.courseLink]?.isPending)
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
  if (disableDownloadAll.value) {
    return
  }

  if (!activeTab.value?.id) {
    logger.debug("Failed to get active tab id")
    return
  }

  if (!courses.value || courses.value.length === 0) {
    logger.debug("No courses found to download all")
    return
  }

  sendEvent("dashboard-download-all")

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
    const id = getCourseDownloadId(COMMANDS.DASHBOARD_DOWNLOAD_COURSE, course)
    const requestId = createDownloadRequestId()
    activeDownloads.set(course.link, { id, requestId })
    const initialDownloadState: DownloadProgressMessage = {
      command: COMMANDS.DOWNLOAD_PROGRESS,
      id,
      requestId,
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
    Object.assign(downloadState, { [course.link]: courseDownloadState })

    chrome.tabs.sendMessage(tabId, {
      command: COMMANDS.DASHBOARD_DOWNLOAD_COURSE,
      link: course.link,
      requestId: courseDownloadState.requestId,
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
    if (shouldIgnoreDownloadProgress(downloadProgressMessage)) {
      return
    }

    const { courseLink } = downloadProgressMessage
    clearScheduledStateReset(courseLink)
    rememberFailures(downloadProgressMessage)
    downloadState[courseLink] = downloadProgressMessage

    if (downloadProgressMessage.isDone) {
      activeDownloads.delete(courseLink)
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

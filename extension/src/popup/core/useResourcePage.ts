import { computed, reactive, ref } from "vue"
import {
  Activity,
  CourseCrawlMessage,
  DownloadProgressMessage,
  Message,
  PageScanResultMessage,
  Resource,
  VideoScanResultMessage,
} from "@types"
import { COMMANDS } from "@shared/constants"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import type { DownloadFailure } from "@shared/downloadFailure"
import { sendEvent } from "@shared/helpers"
import { activeTab, options } from "../state"
import { onMessage, sendToActiveTab } from "./messaging"
import {
  DownloadProgress,
  DownloadResult,
  getPendingProgress,
  toDownloadProgress,
} from "./progress"
import { isNewOrUpdated, useResourceSelection } from "./selection"

export const RESOURCE_PAGE_KIND = {
  COURSE: "COURSE",
  VIDEOSERVICE: "VIDEOSERVICE",
} as const

export type ResourcePageKind = (typeof RESOURCE_PAGE_KIND)[keyof typeof RESOURCE_PAGE_KIND]

export const DOWNLOAD_PHASE = {
  IDLE: "IDLE",
  RUNNING: "RUNNING",
  FINISHED: "FINISHED",
} as const

export type DownloadPhase = (typeof DOWNLOAD_PHASE)[keyof typeof DOWNLOAD_PHASE]

const FILE_NAME_OPTION_KEYS = [
  "prependCourseShortcutToFileName",
  "prependCourseNameToFileName",
  "prependSectionToFileName",
  "prependSectionIndexToFileName",
  "prependSectionIndexToFolderName",
  "prependFileIndexToFileName",
] as const

export type FileNameOptionKey = (typeof FILE_NAME_OPTION_KEYS)[number]
export type FileNameOptions = Record<FileNameOptionKey, boolean>

export const FILE_NAME_OPTION_LABELS: Record<FileNameOptionKey, string> = {
  prependCourseShortcutToFileName: "Course shortcut",
  prependCourseNameToFileName: "Course name",
  prependSectionToFileName: "Section name",
  prependSectionIndexToFileName: "Section number",
  prependSectionIndexToFolderName: "Section number on folders",
  prependFileIndexToFileName: "File number",
}

const EVENT_PAGE_NAMES: Record<ResourcePageKind, string> = {
  COURSE: "course-page",
  VIDEOSERVICE: "videoservice-page",
}
const EVENT_SELECTION_EVERYTHING = "simple"
const EVENT_SELECTION_PICKED = "detailed"
const EVENT_ONLY_NEW_SUFFIX = "only-new"

function getStoredFileNameOptions(): FileNameOptions {
  const storedOptions = options.value ?? defaultExtensionOptions
  const entries = FILE_NAME_OPTION_KEYS.map((key) => [key, storedOptions[key]])
  return Object.fromEntries(entries)
}

function getScannedResources(kind: ResourcePageKind, message: Message): Resource[] {
  if (kind === RESOURCE_PAGE_KIND.VIDEOSERVICE) {
    return (message as VideoScanResultMessage).videoResources
  }
  return (message as PageScanResultMessage).resources
}

/** Everything a course, section, activity or video page shows and does, without any markup. */
export function useResourcePage(kind: ResourcePageKind, designId: string) {
  const isScanning = ref(true)
  const courseName = ref("")
  const courseShortcut = ref("")
  const resources = ref<Resource[]>([])
  const activities = ref<Activity[]>([])
  const newActivities = computed(() => activities.value.filter((activity) => activity.isNew))

  const selection = useResourceSelection(resources)
  const hasUpdates = computed(() => selection.counts.value.newOrUpdated > 0)
  const isSelectionOnlyUpdates = computed(() => {
    const { selected, newOrUpdated } = selection.counts.value
    return selected === newOrUpdated && selection.selected.value.every(isNewOrUpdated)
  })

  const fileNameOptions = reactive<FileNameOptions>(getStoredFileNameOptions())
  const showsFileNameOptions = computed(() => options.value?.showDownloadOptions ?? false)

  const phase = ref<DownloadPhase>(DOWNLOAD_PHASE.IDLE)
  const progress = ref<DownloadProgress>(getPendingProgress(0))
  const failures = ref<DownloadFailure[]>([])
  const loginRequired = ref(false)
  const wasCancelled = ref(false)
  let downloadingResources: Resource[] = []

  const result = computed<DownloadResult>(() => ({
    completed: progress.value.completed,
    failed: progress.value.failed,
    failures: failures.value,
    loginRequired: loginRequired.value,
    wasCancelled: wasCancelled.value,
  }))
  const canDownload = computed(
    () => phase.value !== DOWNLOAD_PHASE.RUNNING && selection.counts.value.selected > 0
  )

  function preselectResources() {
    const prefersOnlyNew = options.value?.onlyNewResources ?? false
    if (hasUpdates.value && prefersOnlyNew) {
      selection.selectNewOrUpdated()
      return
    }
    selection.selectAll()
  }

  function onScanResult(message: Message) {
    resources.value = getScannedResources(kind, message).map((r) => ({ ...r, selected: false }))

    if (kind === RESOURCE_PAGE_KIND.COURSE) {
      const scanResult = message as PageScanResultMessage
      activities.value = scanResult.activities
      courseName.value = scanResult.courseName ?? activeTab.value?.title ?? ""
      courseShortcut.value = scanResult.courseShortcut ?? ""
    } else {
      courseName.value = activeTab.value?.title ?? ""
    }

    if (newActivities.value.length > 0) {
      sendToActiveTab({ command: COMMANDS.UPDATE_ACTIVITIES })
    }

    preselectResources()
    isScanning.value = false
  }

  function markDownloadedAsSeen() {
    downloadingResources.forEach((resource) => {
      resource.isNew = false
      resource.isUpdated = false
    })
  }

  function onDownloadProgress(message: DownloadProgressMessage) {
    // Messages of a download that was cancelled here still arrive for a moment
    if (phase.value !== DOWNLOAD_PHASE.RUNNING) return

    progress.value = toDownloadProgress(message)
    if (message.failure) {
      failures.value.push(message.failure)
    }
    if (message.loginRequired) {
      loginRequired.value = true
    }
    if (message.isDone) {
      markDownloadedAsSeen()
      phase.value = DOWNLOAD_PHASE.FINISHED
    }
  }

  function getDownloadEventName(): string {
    const isEverythingSelected = selection.counts.value.selected === selection.counts.value.all
    const isPicked = !isEverythingSelected && !isSelectionOnlyUpdates.value
    const eventParts = [
      "download",
      EVENT_PAGE_NAMES[kind],
      isPicked ? EVENT_SELECTION_PICKED : EVENT_SELECTION_EVERYTHING,
    ]
    if (hasUpdates.value && isSelectionOnlyUpdates.value) {
      eventParts.push(EVENT_ONLY_NEW_SUFFIX)
    }
    return eventParts.join("-")
  }

  function startDownload() {
    if (!canDownload.value) return

    downloadingResources = selection.selected.value
    sendEvent(getDownloadEventName(), true, {
      numberOfFiles: downloadingResources.length,
      design: designId,
    })

    failures.value = []
    loginRequired.value = false
    wasCancelled.value = false
    progress.value = getPendingProgress(downloadingResources.length)
    phase.value = DOWNLOAD_PHASE.RUNNING

    sendToActiveTab({
      command: COMMANDS.COURSE_CRAWL,
      selectedResources: downloadingResources.map((r) => ({ ...r })),
      options: {
        useMoodleFileName:
          options.value?.useMoodleFileName ?? defaultExtensionOptions.useMoodleFileName,
        ...fileNameOptions,
      },
    } satisfies CourseCrawlMessage)
  }

  function cancelDownload() {
    chrome.runtime.sendMessage({ command: COMMANDS.CANCEL_DOWNLOAD } satisfies Message)
    sendEvent(COMMANDS.CANCEL_DOWNLOAD, true)
    wasCancelled.value = true
    phase.value = DOWNLOAD_PHASE.FINISHED
  }

  function dismissResult() {
    phase.value = DOWNLOAD_PHASE.IDLE
  }

  function markAsSeen() {
    sendEvent(`mark-as-seen-${EVENT_PAGE_NAMES[kind]}`, true)
    resources.value.forEach((resource) => {
      resource.isNew = false
      resource.isUpdated = false
    })
    sendToActiveTab({ command: COMMANDS.MARK_AS_SEEN })
  }

  onMessage((message) => {
    if (message.command === COMMANDS.SCAN_RESULT) {
      onScanResult(message)
    }
    if (message.command === COMMANDS.DOWNLOAD_PROGRESS) {
      onDownloadProgress(message as DownloadProgressMessage)
    }
  })

  sendToActiveTab({ command: COMMANDS.INIT_SCAN })

  return {
    kind,
    isScanning,
    courseName,
    courseShortcut,
    resources,
    newActivities,
    selection,
    hasUpdates,
    fileNameOptions,
    showsFileNameOptions,
    phase,
    progress,
    result,
    canDownload,
    startDownload,
    cancelDownload,
    dismissResult,
    markAsSeen,
  }
}

export type ResourcePage = ReturnType<typeof useResourcePage>

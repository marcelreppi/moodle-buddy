<template>
  <div class="content-container pb-5">
    <div v-if="loading">Scanning course...</div>
    <div v-else class="content-container">
      <div
        v-if="showNewActivityInfo"
        id="new-activities"
        class="flex flex-col items-center px-3 text-center"
      >
        <span>The following activities were added to the course:</span>
        <div v-for="(node, i) in newActivities" :key="i" class="font-semibold">
          {{ node.name }}
        </div>
        <hr />
      </div>

      <div
        v-if="showReappearedActivityInfo"
        id="reappeared-activities"
        class="flex flex-col items-center px-3 text-center"
      >
        <span>The following activities are back in the course:</span>
        <div v-for="(node, i) in reappearedActivities" :key="i" class="font-semibold">
          {{ node.name }}
        </div>
        <hr />
      </div>

      <!-- Resource/Activity Overview -->
      <div class="flex flex-col items-center pt-3 text-center">
        <span>
          There
          {{ nResources === 1 ? "is" : "are" }}
          <span class="font-semibold">{{ nResources }}</span>
          {{ " " }}
          <span class="font-semibold">
            {{ view === "course" ? (nResources === 1 ? "resource" : "resources") : "" }}
            {{ view === "videoservice" ? (nResources === 1 ? "video" : "videos") : "" }}
          </span>
          available for download
        </span>

        <div v-if="showResourceChanges" class="flex flex-col items-center mt-2 mb-1">
          <div v-if="showNewOrUpdatedResourceInfo">
            Since last visit
            <template v-if="showNewResourceInfo">
              <span class="font-semibold">
                {{ nNewResources }}
                <span class="underline">new</span>
              </span>
              {{ " " }}
              <span class="font-semibold">
                {{ nNewResources === 1 ? "resource" : "resources" }}
              </span>
              {{ " " }}
              <span>{{ nNewResources === 1 ? "was" : "were" }}</span>
              {{ " " }}
              added
            </template>

            <span v-if="showNewResourceInfo && showUpdatedResourceInfo">
              <br />
              and
            </span>

            <template v-if="showUpdatedResourceInfo">
              <span class="font-semibold">
                {{ nUpdatedResources }}
                <span class="underline">old</span>
              </span>
              {{ " " }}
              <span class="font-semibold">
                {{ nUpdatedResources === 1 ? "resource" : "resources" }}
              </span>
              {{ " " }}
              <span>{{ nUpdatedResources === 1 ? "was" : "were" }}</span>
              {{ " " }}
              updated
            </template>
          </div>
          <div v-if="showReappearedResourceInfo" class="font-semibold">
            {{ reappearedResourceInfo }}
          </div>
          <div v-if="showNewOrUpdatedResourceInfo">
            <label>
              <input v-model="onlyNewResources" type="checkbox" />
              <span class="ml-1">Download only new or updated resources</span>
            </label>
          </div>
          <div class="grid grid-cols-2 mt-1 gap-x-3">
            <div
              class="underline text-gray-600 hover:cursor-pointer hover:text-mb-red"
              @click="toggleDetails(true)"
            >
              Show details
            </div>
            <div
              class="underline text-gray-600 hover:cursor-pointer hover:text-mb-red"
              @click="onMarkAsSeenClick"
            >
              Mark as seen
            </div>
          </div>
        </div>
      </div>

      <!-- Resource Selection -->
      <selection-tab class="w-5/6" :tabs="selectionTabs">
        <template #simple>
          <div class="flex flex-col items-center">
            <slot name="simple-selection"></slot>

            <button
              class="mt-2 text-sm text-gray-600 underline hover:cursor-pointer hover:text-mb-red disabled:text-gray-300 disabled:cursor-default"
              :disabled="disableDownload"
              @click="toggleDetails(false)"
            >
              Show details on selected resources
            </button>
          </div>
        </template>
        <template #detailed>
          <slot name="detailed-selection"></slot>
        </template>
      </selection-tab>

      <div v-if="showDownloadOptions" class="mt-5">
        <div>
          <label>
            <input v-model="prependCourseShortcutToFileName" type="checkbox" />
            <span class="ml-1">Prepend course shortcut to each file name</span>
          </label>
        </div>
        <div>
          <label>
            <input v-model="prependCourseNameToFileName" type="checkbox" />
            <span class="ml-1">Prepend course name to each file name</span>
          </label>
        </div>
        <div>
          <label>
            <input v-model="prependSectionToFileName" type="checkbox" />
            <span class="ml-1">Prepend section name to each file name</span>
          </label>
        </div>
        <div>
          <label>
            <input v-model="prependSectionIndexToFileName" type="checkbox" />
            <span class="ml-1">
              Prepend section index to each file name (a number in the order that the sections
              appear in the course)
            </span>
          </label>
        </div>
        <div>
          <label>
            <input v-model="prependSectionIndexToFolderName" type="checkbox" />
            <span class="ml-1">Prepend section index to each section folder</span>
          </label>
        </div>
        <div>
          <label>
            <input v-model="prependFileIndexToFileName" type="checkbox" />
            <span class="ml-1">
              Prepend file index to each file name (a number in the order that the files appear in
              the course)
            </span>
          </label>
        </div>
      </div>

      <slot v-if="downloadInProgress" name="download-hint"></slot>

      <div class="flex flex-col items-center w-5/6">
        <progress-bar
          v-if="downloadInProgress"
          ref="progressBar"
          action="download"
          :on-done="onDownloadFinished"
          :on-cancel="onDownloadCancel"
        ></progress-bar>

        <button
          v-if="!downloadInProgress"
          class="mt-5 btn btn-primary"
          :disabled="disableDownload"
          @click="onDownload"
        >
          Download
        </button>

        <download-failures
          :failures="failures"
          :login-required="loginRequired"
          class="w-full"
        ></download-failures>
      </div>
    </div>

    <detail-overlay
      v-if="showDetails"
      :resources="showDetailResources"
      :toggle-details="toggleDetails"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, watch, ref } from "vue"
import DetailOverlay from "./DetailOverlay.vue"
import type { DownloadFailure } from "@shared/downloadFailure"
import DownloadFailures from "./DownloadFailures.vue"
import ProgressBar from "./ProgressBar.vue"
import SelectionTab from "./SelectionTab.vue"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { sendEvent } from "@shared/helpers"
import { isFile, isFolder, isVideoServiceVideo } from "@shared/resourceHelpers"
import {
  Activity,
  CancelDownloadMessage,
  CourseCrawlMessage,
  DownloadProgressMessage,
  Message,
  Resource,
} from "@types"
import { activeTab, options, onlyNewResources } from "../state"
import { toMessagePayload } from "../messagePayload"
import { replaceFilesWithFolderArchives } from "@shared/folderArchive"
import { COMMANDS } from "@shared/constants"
import { isFromOtherTab } from "../messageSender"

type SupportedView = "course" | "videoservice"

const props = withDefaults(
  defineProps<{
    view: SupportedView
    // Downloads of the video service belong to no course page
    courseLink?: string
    resources: Resource[]
    activities?: Activity[]
  }>(),
  { courseLink: "" }
)

const emit = defineEmits<{
  (e: "mark-as-seen"): void
  (e: "download", selectedResources: Resource[]): void
}>()

const loading = ref(true)

// Options
const showDownloadOptions = options.value?.showDownloadOptions
const useMoodleFileName = options.value?.useMoodleFileName
const prependCourseNameToFileName = ref(options.value?.prependCourseNameToFileName)
const prependCourseShortcutToFileName = ref(options.value?.prependCourseShortcutToFileName)
const prependSectionToFileName = ref(options.value?.prependSectionToFileName)
const prependSectionIndexToFileName = ref(options.value?.prependSectionIndexToFileName)
const prependSectionIndexToFolderName = ref(options.value?.prependSectionIndexToFolderName)
const prependFileIndexToFileName = ref(options.value?.prependFileIndexToFileName)

// Resource data
const resources = computed(() =>
  props.resources.filter((r) => isFile(r) || isFolder(r) || isVideoServiceVideo(r))
)
const nResources = computed(() => resources.value.length)
const selectedResources = computed(() => resources.value.filter((r) => r.selected))

// A folder whose files are all selected is saved as the ZIP file Moodle offers for it
const resourcesToDownload = computed(() =>
  replaceFilesWithFolderArchives(resources.value, selectedResources.value)
)

const newResources = computed(() => resources.value.filter((r) => r.isNew))
const nNewResources = computed(() => newResources.value.length)
const showNewResourceInfo = computed(() => nNewResources.value > 0)

const updatedResources = computed(() => resources.value.filter((r) => r.isUpdated))
const nUpdatedResources = computed(() => updatedResources.value.length)
const showUpdatedResourceInfo = computed(() => nUpdatedResources.value > 0)
const showNewOrUpdatedResourceInfo = computed(
  () => showNewResourceInfo.value || showUpdatedResourceInfo.value
)

const reappearedResources = computed(() => resources.value.filter((r) => r.isReappeared))
const nReappearedResources = computed(() => reappearedResources.value.length)
const showReappearedResourceInfo = computed(() => nReappearedResources.value > 0)
const reappearedResourceInfo = computed(() => {
  if (nReappearedResources.value === 1) {
    return "1 removed resource is back"
  }
  return `${nReappearedResources.value} removed resources are back`
})
const showResourceChanges = computed(
  () => showNewOrUpdatedResourceInfo.value || showReappearedResourceInfo.value
)

// Activity data
const newActivities = computed(() => props.activities?.filter((n) => n.isNew) ?? [])
const showNewActivityInfo = computed(() => newActivities.value.length > 0)
const reappearedActivities = computed(() => props.activities?.filter((a) => a.isReappeared) ?? [])
const showReappearedActivityInfo = computed(() => reappearedActivities.value.length > 0)

// Mark as seen
const onMarkAsSeenClick = () => {
  onlyNewResources.value = false
  emit("mark-as-seen")

  if (activeTab.value?.id) {
    chrome.tabs.sendMessage(activeTab.value.id, {
      command: COMMANDS.MARK_AS_SEEN,
    } satisfies Message)
  }
}

// Selection Tab
const selectionTabs = [
  {
    id: "simple",
    title: "Simple",
  },
  {
    id: "detailed",
    title: "Detailed",
  },
]

// Detail overlay
const showDetails = ref(false)
const showDetailResources = ref<Resource[]>([])

const toggleDetails = (onlyNew = false) => {
  showDetailResources.value = selectedResources.value

  if (onlyNew) {
    showDetailResources.value = [
      ...newResources.value,
      ...updatedResources.value,
      ...reappearedResources.value,
    ]
  }

  showDetails.value = !showDetails.value

  if (showDetails.value) {
    sendEvent("show-details-course-page", true)
  }
}

// Download functionality
const downloadInProgress = ref(false)
// Stays after the download has ended, because the progress is only shown for a moment
const loginRequired = ref(false)
const failures = ref<DownloadFailure[]>([])
const progressBar = ref<InstanceType<typeof ProgressBar> | null>(null)
const onDownloadFinished = () => {
  setTimeout(() => {
    downloadInProgress.value = false
  }, 3000)
}
const onDownloadCancel = () => {
  chrome.runtime.sendMessage({
    command: COMMANDS.CANCEL_DOWNLOAD,
    courseLink: props.courseLink,
  } satisfies CancelDownloadMessage)
  if (props.view === "videoservice" && activeTab.value?.id) {
    // The page opens one video after the other before the download starts
    chrome.tabs.sendMessage(activeTab.value.id, {
      command: COMMANDS.CANCEL_DOWNLOAD,
      courseLink: props.courseLink,
    } satisfies CancelDownloadMessage)
  }
  downloadInProgress.value = false
  sendEvent(COMMANDS.CANCEL_DOWNLOAD, true)
}

const disableDownload = computed(() => {
  if (downloadInProgress.value) {
    return true
  }

  if (nResources.value === 0) {
    return true
  }

  return resources.value.every((r) => !r.selected)
})

const onDownload = () => {
  downloadInProgress.value = true
  loginRequired.value = false
  failures.value = []

  emit("download", selectedResources.value)

  if (activeTab.value?.id) {
    chrome.tabs.sendMessage(activeTab.value.id, {
      command: COMMANDS.COURSE_CRAWL,
      selectedResources: toMessagePayload(selectedResources.value),
      options: {
        useMoodleFileName: useMoodleFileName ?? defaultExtensionOptions.useMoodleFileName,
        prependCourseNameToFileName:
          prependCourseNameToFileName.value ?? defaultExtensionOptions.prependCourseNameToFileName,
        prependCourseShortcutToFileName:
          prependCourseShortcutToFileName.value ??
          defaultExtensionOptions.prependCourseShortcutToFileName,
        prependSectionToFileName:
          prependSectionToFileName.value ?? defaultExtensionOptions.prependSectionToFileName,
        prependSectionIndexToFileName:
          prependSectionIndexToFileName.value ??
          defaultExtensionOptions.prependSectionIndexToFileName,
        prependSectionIndexToFolderName:
          prependSectionIndexToFolderName.value ??
          defaultExtensionOptions.prependSectionIndexToFolderName,
        prependFileIndexToFileName:
          prependFileIndexToFileName.value ?? defaultExtensionOptions.prependFileIndexToFileName,
      },
    } satisfies CourseCrawlMessage)
  }
}

chrome.runtime.onMessage.addListener(async (message: Message, sender) => {
  const { command } = message
  if (command === COMMANDS.SCAN_RESULT && !isFromOtherTab(sender)) {
    loading.value = false
  }

  if (command === COMMANDS.DOWNLOAD_PROGRESS) {
    onDownloadProgress(message as DownloadProgressMessage)
  }
})

function onDownloadProgress(progress: DownloadProgressMessage) {
  // Messages of a download that was cancelled here still arrive for a moment
  if (!downloadInProgress.value) {
    return
  }
  const isDownloadOfOtherCourse = progress.courseLink !== props.courseLink
  if (isDownloadOfOtherCourse) {
    return
  }

  const { completed, total, errors, failure } = progress
  progressBar.value?.setProgress(total, completed, errors)
  if (failure) {
    failures.value.push(failure)
  }
  if (progress.loginRequired) {
    loginRequired.value = true
  }
}

// Only when the bar appears: a later rendering, e.g. of a failure, must not reset the progress
watch(progressBar, (mountedProgressBar) => {
  mountedProgressBar?.setProgress(resourcesToDownload.value.length)
})
</script>

<style scoped>
.tab {
  @apply flex justify-center items-center border-b-[3px] border-gray-300 hover:cursor-pointer text-sm text-gray-600 pb-1.5;
}

.active-tab {
  @apply border-mb-red text-black;
}
</style>

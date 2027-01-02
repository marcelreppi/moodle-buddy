<template>
  <div class="flex flex-col w-full px-4 py-3 my-2 border border-gray-200 rounded-md">
    <div class="flex items-start justify-between">
      <div>
        {{ course.name }}
        <div
          v-if="hasUpdates && !isDownloadInProgress"
          class="inline-block w-1.5 h-1.5 mb-2 rounded-full bg-mb-red"
        />
        <button
          ref="downloadCourseButton"
          v-if="!isDownloadInProgress"
          class="btn btn-xs btn-ghost"
          @click="onDownloadCourse"
        >
          <ArrowDownTrayIcon class="size-4"></ArrowDownTrayIcon>
        </button>
      </div>
      <div v-if="!isDownloadInProgress" class="flex flex-nowrap">
        <button
          ref="markAsSeenButton"
          v-if="hasUpdates"
          class="btn btn-xs btn-ghost"
          @click="onMarkAsSeenClick"
        >
          <CheckIcon class="size-4"></CheckIcon>
        </button>
        <button ref="openCourseButton" class="btn btn-xs btn-ghost" @click="onOpenCourse">
          <ArrowTopRightOnSquareIcon class="size-4"></ArrowTopRightOnSquareIcon>
        </button>
      </div>
    </div>

    <progress-bar
      v-if="isDownloadInProgress"
      :key="downloadBarKey"
      ref="progressBar"
      action="download"
      :cancelable="canCancelDownload"
      :is-pending="downloadState?.isPending"
      :on-cancel="onCancelDownload"
    ></progress-bar>

    <div v-else-if="hasUpdates">
      <div class="mt-1 text-xs text-gray-700">
        <div v-if="newResources.length > 0" class="font-bold">
          <span>{{ newResources.length }}</span>
          {{ " " }}
          <span>
            {{ newResources.length === 1 ? "new resource" : "new resources" }}
          </span>
        </div>
        <div v-if="updatedResources.length > 0" class="font-bold">
          {{ updatedResources.length }}
          {{ updatedResourcesLabel }}
        </div>
        <div v-if="reappearedResources.length > 0" class="font-bold">
          {{ reappearedResources.length }}
          {{ reappearedResourcesLabel }}
        </div>
        <div v-if="newActivities.length > 0" class="font-bold">
          <span>{{ newActivities.length }}</span>
          {{ " " }}
          <span>
            {{ newActivities.length === 1 ? "new activity" : "new activities" }}
          </span>
        </div>
        <div v-if="reappearedActivities.length > 0" class="font-bold">
          {{ reappearedActivities.length }}
          {{ reappearedActivitiesLabel }}
        </div>
        <div class="flex items-center ml-1 mt-0.5" @click="onDetailClick">
          <div
            class="transition-all mr-1.5 -ml-1 w-1.5 h-1.5 border-t-2 border-black border-r-2 transform"
            :class="showDetails ? 'rotate-[135deg] -mt-0.5' : 'rotate-45'"
          />
          <div class="custom-hover">{{ showDetails ? "Hide" : "Show" }} details</div>
        </div>
        <div v-if="showDetails" class="pl-4 mt-1 text-xs text-gray-600">
          <div v-for="(node, i) in allNewNodes" :key="i">
            <span class="break-all">{{ node.name }} ({{ getResourceLabel(node) }})</span>
          </div>
        </div>
      </div>

      <button
        v-if="downloadCount > 0"
        :key="course.link"
        class="mt-2 btn btn-primary btn-sm"
        @click="onDownloadNewClick"
      >
        {{ downloadLabel }}
      </button>
    </div>

    <div v-else class="mt-1 text-xs text-gray-600">
      <div v-if="course.isNew">
        Scanned for the first time.
        <br />
        Updates will be shown on your next visit.
      </div>
      <div v-else>No new updates</div>
    </div>
    <download-failures :failures="failures" :login-required="loginRequired"></download-failures>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue"
import { useTippy } from "vue-tippy"
import {
  CancelDownloadMessage,
  DashboardCourseData,
  DashboardDownloadCourseMessage,
  DownloadProgressMessage,
  MarkAsSeenMessage,
  Resource,
} from "types"
import { sendEvent } from "@shared/helpers"
import { clearUpdates, isFile, isFolder, isActivity } from "@shared/resourceHelpers"
import useNavigation from "../composables/useNavigation"
import { options, sendToActiveTab } from "../state"
import type { DownloadFailure } from "@shared/downloadFailure"
import DownloadFailures from "./DownloadFailures.vue"
import ProgressBar from "./ProgressBar.vue"
import { COMMANDS } from "@shared/constants"
import { ArrowDownTrayIcon, ArrowTopRightOnSquareIcon, CheckIcon } from "@heroicons/vue/24/outline"

const downloadCourseButton = ref()
useTippy(downloadCourseButton, { content: "Download course" })

const markAsSeenButton = ref()
useTippy(markAsSeenButton, { content: "Mark as seen" })

const openCourseButton = ref()
useTippy(openCourseButton, { content: "Open course" })

const props = withDefaults(
  defineProps<{
    course: DashboardCourseData
    downloadState?: DownloadProgressMessage
    failures: DownloadFailure[]
    loginRequired: boolean
    cancelable?: boolean
  }>(),
  { cancelable: true }
)

const emit = defineEmits<{
  (e: "mark-as-seen"): void
  (
    e: "start-download",
    payload: { command: DashboardDownloadCourseMessage["command"]; courseLink: string }
  ): void
  (e: "cancel-download", courseLink: string): void
}>()

const showDetails = ref(false)

const newResources = computed(() => props.course.resources.filter((n) => n.isNew))
const updatedResources = computed(() => props.course.resources.filter((r) => r.isUpdated))
const reappearedResources = computed(() => props.course.resources.filter((r) => r.isReappeared))
const reappearedResourcesLabel = computed(() => {
  const isSingleResource = reappearedResources.value.length === 1
  return isSingleResource ? "reappeared resource" : "reappeared resources"
})
const downloadCount = computed(() => newResources.value.length + updatedResources.value.length)
const downloadLabel = computed(() => {
  const hasNewResources = newResources.value.length > 0
  const hasUpdatedResources = updatedResources.value.length > 0
  if (hasNewResources && hasUpdatedResources) {
    return "Download new and updated resources"
  }
  if (hasUpdatedResources) {
    return "Download updated resources"
  }
  return "Download new resources"
})
const updatedResourcesLabel = computed(() => {
  const isSingleResource = updatedResources.value.length === 1
  return isSingleResource ? "updated resource" : "updated resources"
})
const newActivities = computed(() => props.course.activities.filter((n) => n.isNew))
const reappearedActivities = computed(() => props.course.activities.filter((a) => a.isReappeared))
const reappearedActivitiesLabel = computed(() => {
  const isSingleActivity = reappearedActivities.value.length === 1
  return isSingleActivity ? "reappeared activity" : "reappeared activities"
})
const allNewNodes = computed(() => [
  ...newResources.value,
  ...updatedResources.value,
  ...reappearedResources.value,
  ...newActivities.value,
  ...reappearedActivities.value,
])
const hasUpdates = computed(() => allNewNodes.value.length > 0)

const progressBar = ref<InstanceType<typeof ProgressBar> | null>(null)
const isDownloadInProgress = computed(() => !!props.downloadState)
const downloadBarKey = computed(
  () => `${props.downloadState?.id ?? ""}:${props.downloadState?.requestId ?? ""}`
)
const canCancelDownload = computed(
  () => props.cancelable && !props.downloadState?.isPending && !props.downloadState?.isDone
)

function syncProgressBar() {
  if (!props.downloadState || props.downloadState.isPending || !progressBar.value) {
    return
  }
  if (!props.downloadState.isDone) {
    progressBar.value.resetProgress()
  }
  progressBar.value.setProgress(
    props.downloadState.total,
    props.downloadState.completed,
    props.downloadState.errors
  )
}

watch([() => props.downloadState, progressBar], syncProgressBar)

const getResourceLabel = (resource: Resource): string => {
  if (isFile(resource)) return "File"
  if (isFolder(resource)) return "Folder"
  if (isActivity(resource)) return "Activity"

  return "Unknown Type"
}

const { openCoursePage } = useNavigation()

function onOpenCourse() {
  openCoursePage(props.course.link)
}

function onDownloadCourse() {
  sendEvent("dashboard-download-course-full", true, {
    numberOfFiles: props.course.resources.length,
  })
  emit("start-download", {
    command: COMMANDS.DASHBOARD_DOWNLOAD_COURSE,
    courseLink: props.course.link,
  })
}

const onDownloadNewClick = (e: Event) => {
  sendEvent("download-dashboard-page", true, { numberOfFiles: downloadCount.value })
  const target = e.target as HTMLButtonElement
  target.disabled = true
  emit("start-download", {
    command: COMMANDS.DASHBOARD_DOWNLOAD_NEW,
    courseLink: props.course.link,
  })
}

function onCancelDownload() {
  chrome.runtime.sendMessage({
    command: COMMANDS.CANCEL_DOWNLOAD,
    courseLink: props.course.link,
  } satisfies CancelDownloadMessage)
  sendEvent(COMMANDS.CANCEL_DOWNLOAD, true)
  emit("cancel-download", props.course.link)
}

const onMarkAsSeenClick = () => {
  sendEvent("mark-as-seen-dashboard-page", true)

  clearUpdates(props.course.resources)
  clearUpdates(props.course.activities)

  sendToActiveTab({
    command: COMMANDS.MARK_AS_SEEN,
    link: props.course.link,
  } satisfies MarkAsSeenMessage)

  emit("mark-as-seen")
}

const onDetailClick = () => {
  showDetails.value = !showDetails.value

  if (showDetails.value) {
    sendEvent("show-details-dashboard-page", true)
  }
}

onMounted(() => {
  if (!options.value) return

  if (hasUpdates.value) {
    showDetails.value = options.value.alwaysShowDetails
  }
})
</script>

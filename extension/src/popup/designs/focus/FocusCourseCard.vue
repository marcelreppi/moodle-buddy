<template>
  <div class="focus-card p-4">
    <div class="flex items-start gap-2">
      <div class="flex-1 min-w-0 font-semibold leading-snug break-words">{{ course.name }}</div>
      <span v-if="course.hasUpdates" class="focus-badge mt-0.5">{{ course.updateCount }} new</span>
    </div>

    <ul v-if="showsNewItems" class="mt-2.5 space-y-1.5 text-[14px]">
      <li v-for="item in shownItems" :key="item.href" class="flex gap-2.5">
        <component :is="item.icon" class="size-5 shrink-0 text-ui-subtle" />
        <span class="min-w-0 break-words">{{ item.name }}</span>
      </li>
      <li v-if="hiddenItemCount > 0">
        <button class="focus-text-button pl-[30px]" @click="showAllItems">
          and {{ hiddenItemCount }} more
        </button>
      </li>
    </ul>

    <div v-if="isDownloading" class="mt-3" aria-live="polite">
      <div class="focus-progress focus-progress-thin">
        <div :style="{ width: `${downloadPercent}%` }"></div>
      </div>
      <div class="mt-1.5 text-[14px] text-ui-muted">{{ downloadText }}</div>
    </div>

    <div v-if="hasResult" class="mt-3">
      <div class="flex items-center gap-2 text-[14px] font-semibold" :class="resultColor">
        <component :is="resultIcon" class="size-5 shrink-0" />
        <span class="flex-1">{{ resultText }}</span>
        <button class="focus-text-button" @click="emit('dismiss')">OK</button>
      </div>
      <focus-failures
        v-if="hasProblems"
        class="mt-2"
        :failures="resultFailures"
        :login-required="isLoginRequired"
      />
    </div>

    <div v-if="!isDownloading" class="flex items-center gap-1 mt-3 -mb-1 -mr-2">
      <button
        v-if="hasNewResources"
        class="focus-button focus-button-soft"
        :disabled="disabled"
        @click="emit('download-new')"
      >
        <ArrowDownTrayIcon class="size-4" />
        {{ downloadNewLabel }}
      </button>
      <span class="flex-1"></span>
      <button
        v-if="course.hasUpdates"
        class="focus-icon-button"
        title="Mark as seen"
        aria-label="Mark as seen"
        @click="emit('mark-as-seen')"
      >
        <CheckIcon class="size-5" />
      </button>
      <button
        v-if="hasResources"
        class="focus-icon-button"
        :title="downloadAllTitle"
        :aria-label="downloadAllTitle"
        :disabled="disabled"
        @click="emit('download-all')"
      >
        <ArrowDownTrayIcon class="size-5" />
      </button>
      <button
        class="focus-icon-button"
        title="Open course"
        aria-label="Open course"
        @click="emit('open')"
      >
        <ArrowTopRightOnSquareIcon class="size-5" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue"
import {
  ArrowDownTrayIcon,
  ArrowTopRightOnSquareIcon,
  CheckCircleIcon,
  CheckIcon,
  DocumentIcon,
  ExclamationTriangleIcon,
  FolderIcon,
  PuzzlePieceIcon,
} from "@heroicons/vue/20/solid"
import { Resource } from "@types"
import { sendEvent } from "@shared/helpers"
import { isActivity, isFolder } from "@shared/resourceHelpers"
import { pluralize } from "../../core/progress"
import { DashboardCourse } from "../../core/useDashboard"
import { options } from "../../state"
import FocusFailures from "./FocusFailures.vue"

const COLLAPSED_ITEM_COUNT = 4
const SUCCESS_COLOR = "text-ui-success"
const WARNING_COLOR = "text-ui-warning"

const props = defineProps<{ course: DashboardCourse; disabled: boolean }>()

const emit = defineEmits<{
  (e: "download-new"): void
  (e: "download-all"): void
  (e: "mark-as-seen"): void
  (e: "open"): void
  (e: "dismiss"): void
}>()

const showsAllItems = ref(options.value?.alwaysShowDetails ?? false)

function showAllItems() {
  showsAllItems.value = true
  sendEvent("show-details-dashboard-page", true)
}

function getItemIcon(resource: Resource) {
  if (isActivity(resource)) return PuzzlePieceIcon
  if (isFolder(resource)) return FolderIcon
  return DocumentIcon
}

const newItems = computed(() =>
  [...props.course.newResources, ...props.course.newActivities].map((resource) => ({
    href: resource.href,
    name: resource.name,
    icon: getItemIcon(resource),
  }))
)
const shownItems = computed(() => {
  if (showsAllItems.value) return newItems.value
  return newItems.value.slice(0, COLLAPSED_ITEM_COUNT)
})
const hiddenItemCount = computed(() => newItems.value.length - shownItems.value.length)

const isDownloading = computed(() => props.course.download !== undefined)
const showsNewItems = computed(() => newItems.value.length > 0 && !isDownloading.value)
const downloadPercent = computed(() => props.course.download?.percent ?? 0)
const downloadText = computed(() => {
  const download = props.course.download
  if (download === undefined || download.isPending) return "Waiting for its turn…"
  return `Downloading ${download.completed} of ${download.attempted}`
})

const hasResources = computed(() => props.course.resources.length > 0)
const hasNewResources = computed(() => props.course.newResources.length > 0)
const downloadNewLabel = computed(() => `Download ${props.course.newResources.length} new`)
const downloadAllTitle = computed(
  () => `Download all ${pluralize(props.course.resources.length, "file")}`
)

const hasResult = computed(() => props.course.result !== undefined)
const resultFailures = computed(() => props.course.result?.failures ?? [])
const isLoginRequired = computed(() => props.course.result?.loginRequired ?? false)
const hasProblems = computed(() => resultFailures.value.length > 0 || isLoginRequired.value)
const resultIcon = computed(() => (hasProblems.value ? ExclamationTriangleIcon : CheckCircleIcon))
const resultColor = computed(() => (hasProblems.value ? WARNING_COLOR : SUCCESS_COLOR))
const resultText = computed(() => {
  const result = props.course.result
  if (result === undefined) return ""
  const downloadedText = `${pluralize(result.completed, "file")} downloaded`
  if (result.failed === 0) return downloadedText
  return `${downloadedText} · ${result.failed} failed`
})
</script>

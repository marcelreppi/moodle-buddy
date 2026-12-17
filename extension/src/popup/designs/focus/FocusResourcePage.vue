<template>
  <div v-if="screen === SCREEN.SCANNING" class="px-4 pb-2" aria-label="Scanning this page">
    <div class="focus-card p-6 space-y-4">
      <div class="focus-skeleton h-3 w-1/3"></div>
      <div class="focus-skeleton h-11 w-1/2"></div>
      <div class="focus-skeleton h-4 w-2/3"></div>
      <div class="focus-skeleton h-11 rounded-full"></div>
    </div>
  </div>

  <div v-else-if="screen === SCREEN.EMPTY" class="focus-screen px-4 pb-2">
    <div class="focus-card flex flex-col items-center p-6 text-center">
      <div class="flex items-center justify-center size-14 rounded-full bg-ui-raised">
        <InboxIcon class="size-7 text-ui-muted" />
      </div>
      <div class="focus-title mt-4">Nothing to download here</div>
      <p class="mt-1.5 text-ui-muted">{{ emptyText }}</p>
      <ul v-if="hasNewActivities" class="w-full mt-4 space-y-1.5 text-left text-[14px]">
        <li v-for="activity in newActivities" :key="activity.href" class="flex gap-2.5">
          <PuzzlePieceIcon class="size-5 shrink-0 text-ui-accent-text" />
          <span class="min-w-0 break-words">{{ activity.name }}</span>
          <span class="focus-badge ml-auto">New</span>
        </li>
      </ul>
    </div>
  </div>

  <focus-download-hero
    v-else-if="screen === SCREEN.DOWNLOAD"
    :is-running="isDownloadRunning"
    :progress="progress"
    :result="result"
    :shows-video-hint="isVideoPage"
    @cancel="cancelDownload"
    @dismiss="onDismissResult"
  />

  <focus-picker v-else-if="screen === SCREEN.PICKER" :page="page" @back="closePicker" />

  <div v-else class="focus-scroll focus-screen px-4 pb-2 space-y-3">
    <div class="focus-card p-6">
      <template v-if="hasUpdates">
        <div class="flex items-center justify-between">
          <span class="focus-eyebrow">Since your last visit</span>
          <button class="focus-text-button text-[13px]" @click="markAsSeen">Mark as seen</button>
        </div>
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-2">
          <span v-for="part in updateParts" :key="part.word" class="flex items-baseline gap-1.5">
            <span class="focus-numeral text-ui-accent-text">{{ part.count }}</span>
            <span class="focus-numeral-word">{{ part.word }}</span>
          </span>
        </div>
        <div class="mt-1.5 text-ui-muted">{{ totalText }}</div>

        <button
          class="focus-button focus-button-primary mt-5"
          data-testid="download-button"
          @click="downloadUpdates"
        >
          <ArrowDownTrayIcon class="size-5" />
          {{ downloadUpdatesLabel }}
        </button>
        <button class="focus-button mt-2.5" @click="downloadEverything">
          {{ downloadAllLabel }}
        </button>
      </template>

      <template v-else>
        <div class="focus-eyebrow">{{ readyEyebrow }}</div>
        <div class="flex items-baseline gap-2 mt-2">
          <span class="focus-numeral">{{ counts.all }}</span>
          <span class="focus-numeral-word">{{ totalWord }}</span>
        </div>
        <div class="mt-1.5 text-ui-muted">{{ breakdownText }}</div>

        <button
          class="focus-button focus-button-primary mt-5"
          data-testid="download-button"
          @click="downloadEverything"
        >
          <ArrowDownTrayIcon class="size-5" />
          Download everything
        </button>
      </template>

      <div v-if="hasNewActivities" class="mt-5 pt-4 border-t border-ui-border">
        <div class="focus-eyebrow">{{ newActivitiesTitle }}</div>
        <ul class="mt-2 space-y-1.5 text-[14px]">
          <li v-for="activity in newActivities" :key="activity.href" class="flex gap-2.5">
            <PuzzlePieceIcon class="size-5 shrink-0 text-ui-accent-text" />
            <span class="min-w-0 break-words">{{ activity.name }}</span>
          </li>
        </ul>
      </div>
    </div>

    <div class="focus-card overflow-hidden">
      <button class="focus-row-button" @click="openPicker">
        <ListBulletIcon class="size-5 text-ui-muted" />
        <span class="flex-1">{{ chooseLabel }}</span>
        <ChevronRightIcon class="size-5 text-ui-subtle" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue"
import {
  ArrowDownTrayIcon,
  ChevronRightIcon,
  InboxIcon,
  ListBulletIcon,
  PuzzlePieceIcon,
} from "@heroicons/vue/20/solid"
import { DESIGN_ID } from "../meta"
import { describeResources } from "../../core/labels"
import { pluralize } from "../../core/progress"
import {
  DOWNLOAD_PHASE,
  RESOURCE_PAGE_KIND,
  ResourcePageKind,
  useResourcePage,
} from "../../core/useResourcePage"
import FocusDownloadHero from "./FocusDownloadHero.vue"
import FocusPicker from "./FocusPicker.vue"

const SCREEN = {
  SCANNING: "SCANNING",
  EMPTY: "EMPTY",
  DOWNLOAD: "DOWNLOAD",
  PICKER: "PICKER",
  HOME: "HOME",
} as const

const props = defineProps<{ kind: ResourcePageKind }>()

const emit = defineEmits<{
  (e: "title", title: string): void
}>()

const page = useResourcePage(props.kind, DESIGN_ID.FOCUS)
const {
  isScanning,
  courseName,
  newActivities,
  selection,
  hasUpdates,
  phase,
  progress,
  result,
  startDownload,
  cancelDownload,
  dismissResult,
  markAsSeen,
} = page
const { counts, downloadable } = selection

watch(courseName, (name) => emit("title", name))

const isVideoPage = props.kind === RESOURCE_PAGE_KIND.VIDEOSERVICE
const showsPicker = ref(false)
const isDownloadRunning = computed(() => phase.value === DOWNLOAD_PHASE.RUNNING)

const screen = computed(() => {
  if (isScanning.value) return SCREEN.SCANNING
  if (counts.value.all === 0) return SCREEN.EMPTY
  if (phase.value !== DOWNLOAD_PHASE.IDLE) return SCREEN.DOWNLOAD
  if (showsPicker.value) return SCREEN.PICKER
  return SCREEN.HOME
})

const emptyText = isVideoPage
  ? "Moodle Buddy found no video on this page."
  : "Moodle Buddy found no files or folders on this page."
const readyEyebrow = isVideoPage ? "On this page" : "In this course"
const chooseLabel = isVideoPage ? "Choose videos…" : "Choose files…"

const hasNewActivities = computed(() => newActivities.value.length > 0)
const newActivitiesTitle = computed(() =>
  newActivities.value.length === 1 ? "New activity" : "New activities"
)

const updateParts = computed(() => {
  const parts = [
    { count: counts.value.new, word: "new" },
    { count: counts.value.updated, word: "updated" },
  ]
  return parts.filter((part) => part.count > 0)
})
const totalText = computed(() => `of ${describeResources(downloadable.value)} in this course`)
const downloadUpdatesLabel = computed(
  () => `Download ${pluralize(counts.value.newOrUpdated, "new file")}`
)
const downloadAllLabel = computed(() => `Download all ${counts.value.all}`)

const hasSeveralKinds = computed(() => counts.value.files > 0 && counts.value.folders > 0)
const totalWord = computed(() => {
  if (isVideoPage) return counts.value.all === 1 ? "video" : "videos"
  if (hasSeveralKinds.value) return "items"
  if (counts.value.folders > 0) return counts.value.all === 1 ? "folder" : "folders"
  return counts.value.all === 1 ? "file" : "files"
})
const breakdownText = computed(() => {
  if (hasSeveralKinds.value) return describeResources(downloadable.value)
  return "Ready when you are"
})

function downloadUpdates() {
  selection.selectNewOrUpdated()
  startDownload()
}

function downloadEverything() {
  selection.selectAll()
  startDownload()
}

function openPicker() {
  showsPicker.value = true
}

function closePicker() {
  showsPicker.value = false
  selection.resetView()
}

function onDismissResult() {
  closePicker()
  dismissResult()
}
</script>

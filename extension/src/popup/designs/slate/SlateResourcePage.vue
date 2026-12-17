<template>
  <div v-if="isScanning" class="p-3 space-y-2.5" aria-label="Scanning this page">
    <div class="slate-skeleton h-8"></div>
    <div v-for="width in SKELETON_ROW_WIDTHS" :key="width" class="flex items-center gap-2">
      <div class="slate-skeleton size-4"></div>
      <div class="slate-skeleton h-3.5" :style="{ width }"></div>
    </div>
  </div>

  <div v-else-if="isEmpty" class="flex flex-col items-center px-8 py-8 text-center">
    <InboxIcon class="size-8 text-ui-subtle" />
    <div class="mt-2 text-[15px] font-semibold">Nothing to download here</div>
    <p class="mt-1 text-ui-muted">{{ emptyText }}</p>
    <div v-if="hasNewActivities" class="mt-3 text-[12px] text-ui-muted">
      {{ newActivitiesText }}
    </div>
  </div>

  <template v-else>
    <section
      v-if="showsUpdates"
      class="shrink-0 mx-3 mt-3 px-3 py-2.5 rounded-lg bg-ui-accent-soft"
    >
      <div class="font-semibold">{{ updateSummary }}</div>
      <div v-if="hasNewActivities" class="text-[12px] text-ui-muted">{{ newActivitiesText }}</div>
      <div v-if="hasUpdates" class="flex gap-4 mt-1.5 text-[12px] font-medium">
        <button class="text-ui-accent-text hover:underline" @click="selection.selectNewOrUpdated">
          Select only these
        </button>
        <button class="text-ui-accent-text hover:underline" @click="markAsSeen">
          Mark as seen
        </button>
      </div>
    </section>

    <div class="shrink-0 px-3 pt-3">
      <div class="relative">
        <MagnifyingGlassIcon
          class="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-ui-subtle pointer-events-none"
        />
        <input
          ref="searchInput"
          v-model="search"
          class="w-full h-8 pl-8 pr-2.5 rounded-md border border-ui-border-strong bg-ui-surface placeholder:text-ui-subtle"
          type="search"
          :placeholder="searchPlaceholder"
        />
      </div>
      <div class="flex flex-wrap gap-1.5 mt-2">
        <button
          v-for="chip in filterChips"
          :key="chip.filter"
          class="h-6 px-2.5 rounded-full border text-[12px] font-medium"
          :class="chip.isActive ? ACTIVE_CHIP_CLASSES : INACTIVE_CHIP_CLASSES"
          :aria-pressed="chip.isActive"
          @click="filter = chip.filter"
        >
          {{ chip.label }}
          <span class="opacity-70">{{ chip.count }}</span>
        </button>
      </div>
    </div>

    <div class="flex flex-col flex-1 min-h-0 mt-2 border-y border-ui-border bg-ui-surface">
      <label
        class="flex items-center shrink-0 gap-2.5 px-3 h-8 border-b border-ui-border text-[12px] text-ui-muted cursor-pointer"
      >
        <input
          type="checkbox"
          :checked="isEverythingVisibleSelected"
          :indeterminate="isVisiblePartlySelected"
          :disabled="isDownloadRunning"
          @change="selection.toggleVisible"
        />
        <span class="flex-1">{{ selectionSummary }}</span>
      </label>

      <div class="flex-1 min-h-[96px] overflow-y-auto slate-scroll py-1">
        <div v-if="sections.length === 0" class="px-3 py-5 text-center text-ui-muted">
          No file matches
          <button class="underline slate-link" @click="selection.resetView">Show all</button>
        </div>
        <div v-for="section in sections" :key="section.key">
          <button
            v-if="hasNamedSections"
            class="flex items-center w-full gap-2 px-3 pt-2 pb-1 text-left text-[11px] font-semibold uppercase tracking-wide text-ui-subtle hover:text-ui-text"
            title="Select or deselect this section"
            :disabled="isDownloadRunning"
            @click="selection.toggleSection(section)"
          >
            <span class="flex-1 truncate">{{ section.name || UNNAMED_SECTION_LABEL }}</span>
            <span class="font-normal normal-case tracking-normal">
              {{ getSectionSummary(section) }}
            </span>
          </button>
          <slate-resource-row
            v-for="resource in section.resources"
            :key="resource.href"
            :resource="resource"
            :disabled="isDownloadRunning"
            @toggle="selection.toggle(resource)"
            @open="openURL(resource.href)"
          />
        </div>
      </div>
    </div>

    <div class="p-3 shrink-0 max-h-[60%] overflow-y-auto slate-scroll">
      <template v-if="phase === DOWNLOAD_PHASE.IDLE">
        <div v-if="showsFileNameOptions" class="mb-2.5">
          <div class="text-[12px] text-ui-muted">Put in front of every file name</div>
          <div class="flex flex-wrap gap-1.5 mt-1.5">
            <button
              v-for="option in fileNameChips"
              :key="option.key"
              class="h-6 px-2.5 rounded-full border text-[12px] font-medium"
              :class="option.isActive ? ACTIVE_CHIP_CLASSES : INACTIVE_CHIP_CLASSES"
              :aria-pressed="option.isActive"
              @click="fileNameOptions[option.key] = !option.isActive"
            >
              {{ option.label }}
            </button>
          </div>
          <div class="mt-1.5 text-[12px] text-ui-subtle break-all">
            Example:
            <span class="font-mono text-ui-muted">{{ fileNameExample }}</span>
          </div>
        </div>

        <button
          class="slate-button slate-button-primary w-full"
          data-testid="download-button"
          :disabled="!canDownload"
          @click="startDownload"
        >
          <ArrowDownTrayIcon class="size-4" />
          {{ downloadLabel }}
        </button>
      </template>

      <template v-else>
        <p v-if="showsVideoHint" class="mb-2.5 text-[12px] text-ui-muted">
          Keep this page open and do not click anything on it until every video has started. Many
          videos at once can be slow.
        </p>
        <slate-download-panel
          :is-running="isDownloadRunning"
          :progress="progress"
          :result="result"
          @cancel="cancelDownload"
          @dismiss="dismissResult"
        />
      </template>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { ArrowDownTrayIcon, InboxIcon, MagnifyingGlassIcon } from "@heroicons/vue/20/solid"
import { DESIGN_ID } from "../meta"
import useNavigation from "../../composables/useNavigation"
import { describeResources } from "../../core/labels"
import { getPathPreview } from "../../core/pathPreview"
import { pluralize } from "../../core/progress"
import {
  RESOURCE_FILTER,
  ResourceFilter,
  ResourceSection,
  SELECTION_STATE,
} from "../../core/selection"
import {
  DOWNLOAD_PHASE,
  FILE_NAME_OPTION_LABELS,
  FileNameOptionKey,
  RESOURCE_PAGE_KIND,
  ResourcePageKind,
  useResourcePage,
} from "../../core/useResourcePage"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { options } from "../../state"
import SlateDownloadPanel from "./SlateDownloadPanel.vue"
import SlateResourceRow from "./SlateResourceRow.vue"

const SKELETON_ROW_WIDTHS = ["62%", "48%", "71%", "55%", "40%", "66%"]
const UNNAMED_SECTION_LABEL = "Other"
const ACTIVE_CHIP_CLASSES = "border-transparent bg-ui-text text-ui-surface"
const INACTIVE_CHIP_CLASSES = "border-ui-border-strong text-ui-muted hover:text-ui-text"
const PATH_SEPARATOR = " / "
const SEARCH_SHORTCUT_KEY = "/"

const props = defineProps<{ kind: ResourcePageKind }>()

const emit = defineEmits<{
  (e: "title", title: string): void
}>()

const page = useResourcePage(props.kind, DESIGN_ID.SLATE)
const {
  isScanning,
  courseName,
  courseShortcut,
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
} = page
const { filter, search, sections, hasNamedSections, counts, visible, isFiltered } = selection
const { openURL } = useNavigation()

watch(courseName, (name) => emit("title", name))

const searchInput = ref<HTMLInputElement>()

function focusSearchOnShortcut(event: KeyboardEvent) {
  const isTyping = event.target instanceof HTMLInputElement
  if (event.key !== SEARCH_SHORTCUT_KEY || isTyping) return

  event.preventDefault()
  searchInput.value?.focus()
}

onMounted(() => document.addEventListener("keydown", focusSearchOnShortcut))
onBeforeUnmount(() => document.removeEventListener("keydown", focusSearchOnShortcut))

const isVideoPage = props.kind === RESOURCE_PAGE_KIND.VIDEOSERVICE
const isEmpty = computed(() => counts.value.all === 0)
const emptyText = isVideoPage
  ? "Moodle Buddy found no video on this page."
  : "Moodle Buddy found no files or folders on this page."
const searchPlaceholder = isVideoPage ? "Search videos  ( / )" : "Search files  ( / )"

const hasNewActivities = computed(() => newActivities.value.length > 0)
const showsUpdates = computed(() => hasUpdates.value || hasNewActivities.value)
const newActivitiesText = computed(() => {
  const names = newActivities.value.map((activity) => activity.name).join(", ")
  const noun = newActivities.value.length === 1 ? "New activity" : "New activities"
  return `${noun}: ${names}`
})
const updateSummary = computed(() => {
  const parts: string[] = []
  if (counts.value.new > 0) parts.push(`${counts.value.new} new`)
  if (counts.value.updated > 0) parts.push(`${counts.value.updated} updated`)
  if (parts.length === 0) return "New since your last visit"

  const noun = counts.value.newOrUpdated === 1 ? "file" : "files"
  return `${parts.join(" and ")} ${noun} since your last visit`
})

interface FilterChip {
  filter: ResourceFilter
  label: string
  count: number
  isActive: boolean
}

const filterChips = computed<FilterChip[]>(() => {
  const candidates = [
    { filter: RESOURCE_FILTER.ALL, label: "All", count: counts.value.all },
    { filter: RESOURCE_FILTER.NEW, label: "New", count: counts.value.newOrUpdated },
    { filter: RESOURCE_FILTER.FILES, label: "Files", count: counts.value.files },
    { filter: RESOURCE_FILTER.FOLDERS, label: "Folders", count: counts.value.folders },
  ]
  const isAlwaysShown = (candidate: { filter: ResourceFilter }) =>
    candidate.filter === RESOURCE_FILTER.ALL
  const isUseful = (candidate: { count: number }) =>
    candidate.count > 0 && candidate.count < counts.value.all
  return candidates
    .filter((candidate) => isAlwaysShown(candidate) || isUseful(candidate))
    .map((candidate) => ({ ...candidate, isActive: candidate.filter === filter.value }))
})

const isDownloadRunning = computed(() => phase.value === DOWNLOAD_PHASE.RUNNING)
const isEverythingVisibleSelected = computed(
  () => selection.visibleSelectionState.value === SELECTION_STATE.ALL
)
const isVisiblePartlySelected = computed(
  () => selection.visibleSelectionState.value === SELECTION_STATE.SOME
)
const selectionSummary = computed(() => {
  const selectedText = `${counts.value.selected} of ${counts.value.all} selected`
  if (!isFiltered.value) return selectedText
  return `${selectedText} · ${visible.value.length} shown`
})

function getSectionSummary(section: ResourceSection): string {
  const selectedCount = section.resources.filter((resource) => resource.selected).length
  return `${selectedCount}/${section.resources.length}`
}

const downloadLabel = computed(() => {
  if (counts.value.selected === 0) return "Select files to download"
  return `Download ${describeResources(selection.selected.value)}`
})

const fileNameChips = computed(() =>
  (Object.keys(FILE_NAME_OPTION_LABELS) as FileNameOptionKey[]).map((key) => ({
    key,
    label: FILE_NAME_OPTION_LABELS[key],
    isActive: fileNameOptions[key],
  }))
)
const fileNameExample = computed(() => {
  const exampleResource = selection.selected.value[0] ?? selection.downloadable.value[0]
  const { folders, fileName } = getPathPreview(exampleResource, {
    courseName: courseName.value,
    courseShortcut: courseShortcut.value,
    fileNameOptions,
    folderOptions: options.value ?? defaultExtensionOptions,
  })
  return [...folders, fileName].join(PATH_SEPARATOR)
})

const showsVideoHint = computed(() => isVideoPage && isDownloadRunning.value)
</script>

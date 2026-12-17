<template>
  <div class="focus-screen flex flex-col flex-1 min-h-0">
    <div class="flex items-center shrink-0 gap-1 pl-2 pr-4">
      <button class="focus-icon-button" title="Back" aria-label="Back" @click="emit('back')">
        <ArrowLeftIcon class="size-5" />
      </button>
      <div class="relative flex-1">
        <MagnifyingGlassIcon
          class="absolute left-3.5 top-1/2 -translate-y-1/2 size-5 text-ui-subtle pointer-events-none"
        />
        <input
          v-model="search"
          class="w-full h-10 pl-10 pr-4 rounded-full border-[1.5px] border-ui-border-strong bg-ui-surface placeholder:text-ui-subtle"
          type="search"
          :placeholder="searchPlaceholder"
          :aria-label="searchPlaceholder"
        />
      </div>
    </div>

    <div class="flex flex-wrap shrink-0 gap-2 px-4 pt-2.5">
      <button
        v-for="chip in filterChips"
        :key="chip.filter"
        class="focus-chip"
        :aria-pressed="chip.isActive"
        @click="filter = chip.filter"
      >
        {{ chip.label }}
        <span class="opacity-70">{{ chip.count }}</span>
      </button>
    </div>

    <div class="focus-card flex flex-col flex-1 min-h-[120px] mx-4 mt-3 overflow-hidden">
      <label
        class="flex items-center shrink-0 gap-3 px-4 h-11 border-b border-ui-border text-[14px] font-semibold cursor-pointer"
      >
        <input
          type="checkbox"
          :checked="isEverythingVisibleSelected"
          :indeterminate="isVisiblePartlySelected"
          @change="selection.toggleVisible"
        />
        <span class="flex-1">{{ selectionSummary }}</span>
      </label>

      <div class="focus-scroll flex-1 min-h-0 pb-1">
        <div v-if="sections.length === 0" class="px-4 py-6 text-center text-ui-muted">
          Nothing matches.
          <button class="focus-text-button underline" @click="selection.resetView">
            Show everything
          </button>
        </div>
        <div v-for="section in sections" :key="section.key">
          <div v-if="hasNamedSections" class="flex items-center gap-2 pl-4 pr-2 pt-3 pb-0.5">
            <span class="focus-eyebrow flex-1 truncate">
              {{ section.name || UNNAMED_SECTION_LABEL }}
            </span>
            <button
              class="focus-text-button px-2 text-[13px]"
              @click="selection.toggleSection(section)"
            >
              {{ getSectionToggleLabel(section) }}
            </button>
          </div>
          <label
            v-for="resource in section.resources"
            :key="resource.href"
            class="flex items-center gap-3 px-4 min-h-[36px] py-1.5 cursor-pointer hover:bg-ui-raised"
          >
            <input
              type="checkbox"
              :checked="resource.selected"
              @change="selection.toggle(resource)"
            />
            <component :is="getIcon(resource)" class="size-5 shrink-0 text-ui-subtle" />
            <span class="flex-1 min-w-0 text-[14px] leading-snug break-words">
              {{ resource.name }}
            </span>
            <span v-if="getUpdateLabel(resource)" class="focus-badge">
              {{ getUpdateLabel(resource) }}
            </span>
          </label>
        </div>
      </div>
    </div>

    <details v-if="showsFileNameOptions" class="focus-card shrink-0 mx-4 mt-3 overflow-hidden">
      <summary class="focus-row-button min-h-[44px] text-[14px]">File names</summary>
      <div class="focus-scroll max-h-[150px] px-4 pb-3">
        <div class="text-[13px] text-ui-muted">Put in front of every file name:</div>
        <button
          v-for="option in fileNameSwitches"
          :key="option.key"
          class="flex items-center w-full gap-3 min-h-[36px] text-left text-[14px] cursor-pointer"
          role="switch"
          :aria-checked="option.isActive"
          @click="fileNameOptions[option.key] = !option.isActive"
        >
          <span class="focus-switch"></span>
          {{ option.label }}
        </button>
        <div class="mt-2 px-3 py-2 rounded-lg bg-ui-raised text-[12.5px] break-all">
          <span class="text-ui-subtle">Example:</span>
          {{ fileNameExample }}
        </div>
      </div>
    </details>

    <div class="shrink-0 px-4 pt-3 pb-1">
      <button
        class="focus-button focus-button-primary"
        :disabled="!canDownload"
        @click="startDownload"
      >
        <ArrowDownTrayIcon class="size-5" />
        {{ downloadLabel }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import {
  ArrowDownTrayIcon,
  ArrowLeftIcon,
  DocumentIcon,
  FilmIcon,
  FolderIcon,
  MagnifyingGlassIcon,
} from "@heroicons/vue/20/solid"
import { Resource } from "@types"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { isFolder, isVideoServiceVideo } from "@shared/resourceHelpers"
import { getUpdateLabel } from "../../core/labels"
import { getPathPreview } from "../../core/pathPreview"
import {
  getSelectionState,
  RESOURCE_FILTER,
  ResourceFilter,
  ResourceSection,
  SELECTION_STATE,
} from "../../core/selection"
import {
  FILE_NAME_OPTION_LABELS,
  FileNameOptionKey,
  RESOURCE_PAGE_KIND,
  ResourcePage,
} from "../../core/useResourcePage"
import { options } from "../../state"

const UNNAMED_SECTION_LABEL = "Other"
const PATH_SEPARATOR = " / "
const SELECT_SECTION_LABEL = "Select all"
const DESELECT_SECTION_LABEL = "Deselect all"

const props = defineProps<{ page: ResourcePage }>()

const emit = defineEmits<{
  (e: "back"): void
}>()

const {
  kind,
  courseName,
  courseShortcut,
  selection,
  fileNameOptions,
  showsFileNameOptions,
  canDownload,
  startDownload,
} = props.page
const { filter, search, sections, hasNamedSections, counts, visible, isFiltered } = selection

const isVideoPage = kind === RESOURCE_PAGE_KIND.VIDEOSERVICE
const searchPlaceholder = isVideoPage ? "Search videos" : "Search files"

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

function getSectionToggleLabel(section: ResourceSection): string {
  const isSectionSelected = getSelectionState(section.resources) === SELECTION_STATE.ALL
  return isSectionSelected ? DESELECT_SECTION_LABEL : SELECT_SECTION_LABEL
}

function getIcon(resource: Resource) {
  if (isFolder(resource)) return FolderIcon
  if (isVideoServiceVideo(resource)) return FilmIcon
  return DocumentIcon
}

const downloadLabel = computed(() => {
  if (counts.value.selected === 0) return "Tick what you need"
  return `Download ${counts.value.selected} selected`
})

const fileNameSwitches = computed(() =>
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
</script>

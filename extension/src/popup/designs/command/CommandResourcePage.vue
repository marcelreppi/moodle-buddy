<template>
  <div v-if="isScanning" class="cmd-screen" aria-label="Scanning this page">
    <div class="cmd-mono text-ui-muted">
      scanning page
      <span class="cmd-caret"></span>
    </div>
    <div class="mt-4 space-y-3">
      <div
        v-for="width in SKELETON_ROW_WIDTHS"
        :key="width"
        class="cmd-skeleton"
        :style="{ width }"
      ></div>
    </div>
  </div>

  <div v-else-if="isEmpty" class="cmd-screen">
    <div class="cmd-mono text-ui-subtle">{{ emptyCountText }}</div>
    <div class="mt-2 text-[14px] font-semibold">Nothing to download here</div>
    <p class="mt-0.5 text-ui-muted">{{ emptyText }}</p>
    <p v-if="hasNewActivities" class="mt-3 text-ui-muted">
      <span class="cmd-dot mr-1.5"></span>
      {{ newActivitiesText }}
    </p>
  </div>

  <template v-else>
    <div class="cmd-prompt">
      <ChevronRightIcon class="cmd-prompt-glyph" aria-hidden="true" />
      <input
        ref="searchInput"
        v-model="search"
        type="text"
        role="combobox"
        autocomplete="off"
        spellcheck="false"
        aria-expanded="true"
        :aria-controls="LIST_ID"
        :aria-activedescendant="CURSOR_ROW_ID"
        :aria-label="searchPlaceholder"
        :placeholder="searchPlaceholder"
        :readonly="!isIdle"
      />
      <command-key
        v-if="isSearching"
        :keys="KEY_LABEL.ESCAPE"
        label="clear"
        @click="selection.resetView"
      />
    </div>

    <div class="cmd-tabs cmd-mono" role="tablist" @mousedown.prevent>
      <button
        v-for="tab in filterTabs"
        :key="tab.filter"
        class="cmd-tab"
        type="button"
        role="tab"
        tabindex="-1"
        :aria-selected="tab.isActive"
        :disabled="!isIdle"
        @click="filter = tab.filter"
      >
        {{ tab.label }}
        <span class="cmd-tab-count">{{ tab.count }}</span>
      </button>
    </div>

    <div v-if="showsUpdates" class="cmd-banner" @mousedown.prevent>
      <div class="flex items-center gap-2">
        <span class="cmd-dot"></span>
        <span class="flex-1 min-w-0 font-medium">{{ updateSummary }}</span>
        <template v-if="hasUpdates">
          <button
            class="cmd-text-button cmd-mono"
            type="button"
            :disabled="!isIdle"
            :aria-keyshortcuts="SELECT_NEW_SHORTCUT"
            @click="selection.selectNewOrUpdated"
          >
            {{ KEY_LABEL.SELECT_NEW }} select these
          </button>
          <span class="cmd-mono text-ui-subtle" aria-hidden="true">·</span>
          <button class="cmd-text-button cmd-mono" type="button" @click="markAsSeen">
            mark as seen
          </button>
        </template>
      </div>
      <div v-if="hasNewActivities" class="pl-3.5 text-ui-muted truncate" :title="newActivitiesText">
        {{ newActivitiesText }}
      </div>
    </div>

    <div v-if="showsReport" class="cmd-list cmd-scroll px-3 !py-3">
      <command-report :failures="result.failures" :login-required="result.loginRequired" />
    </div>

    <div
      v-else
      :id="LIST_ID"
      ref="listElement"
      class="cmd-list cmd-scroll"
      role="listbox"
      aria-multiselectable="true"
      :aria-label="listLabel"
      @mousedown.prevent
    >
      <div v-if="rows.length === 0" class="px-3 py-6 text-center text-ui-muted">
        No match for “{{ search }}”
        <command-key
          class="ml-2"
          :keys="KEY_LABEL.ESCAPE"
          label="show all"
          @click="selection.resetView"
        />
      </div>
      <div v-for="section in sections" :key="section.key" role="group">
        <button
          v-if="hasNamedSections"
          class="cmd-rule cmd-mono"
          type="button"
          tabindex="-1"
          title="Select or deselect this section"
          :disabled="!isIdle"
          @click="selection.toggleSection(section)"
        >
          <span class="truncate">{{ section.name || UNNAMED_SECTION_LABEL }}</span>
          <span class="cmd-rule-line"></span>
          <span>{{ getSectionSummary(section) }}</span>
        </button>
        <command-resource-row
          v-for="resource in section.resources"
          :key="resource.href"
          :resource="resource"
          :is-cursor="isCursor(resource)"
          :disabled="!isIdle"
          @toggle="onRowClick(resource)"
          @open="openURL(resource.href)"
        />
      </div>
    </div>

    <div v-if="showsNameOptions" class="cmd-bar !py-1.5" @mousedown.prevent>
      <div class="flex flex-wrap items-center gap-1 cmd-mono">
        <span class="mr-1 text-ui-subtle">prefix</span>
        <button
          v-for="option in fileNameChips"
          :key="option.key"
          class="cmd-chip"
          type="button"
          tabindex="-1"
          :aria-pressed="option.isActive"
          @click="fileNameOptions[option.key] = !option.isActive"
        >
          {{ option.label }}
        </button>
      </div>
      <div class="mt-1 cmd-mono text-ui-subtle break-all">
        →
        <span class="text-ui-muted">{{ fileNameExample }}</span>
      </div>
    </div>

    <div class="cmd-bar" @mousedown.prevent>
      <template v-if="isIdle">
        <div class="flex items-center gap-3">
          <button
            class="cmd-primary flex-1"
            type="button"
            data-testid="download-button"
            :aria-keyshortcuts="KEY.ENTER"
            :disabled="!canDownload"
            @click="startDownload"
          >
            <kbd class="cmd-kbd cmd-mono">{{ KEY_LABEL.ENTER }}</kbd>
            <span class="truncate">{{ downloadLabel }}</span>
          </button>
          <span class="cmd-mono text-ui-muted">{{ selectedText }}</span>
        </div>
        <div class="cmd-hints mt-2">
          <command-key :keys="KEY_LABEL.MOVE" label="move" @click="moveCursor(NEXT_ROW)" />
          <command-key :keys="KEY_LABEL.SPACE" label="select" @click="toggleCursorRow" />
          <command-key
            v-if="filterTabs.length > 1"
            :keys="KEY_LABEL.TAB"
            label="filter"
            @click="cycleFilter(NEXT_TAB)"
          />
          <command-key :keys="KEY_LABEL.SELECT_ALL" :label="selectAllLabel" @click="toggleAll" />
        </div>
      </template>

      <template v-else-if="isRunning">
        <div class="flex items-center gap-3" aria-live="polite">
          <command-meter :percent="progress.percent" />
          <span class="cmd-mono text-ui-text">{{ progressCountText }}</span>
          <command-key :keys="KEY_LABEL.ESCAPE" label="cancel" @click="cancelDownload" />
        </div>
        <div class="mt-1.5 cmd-mono text-ui-subtle">
          {{ runningText }}
          <span v-if="progress.failed > 0" class="text-ui-warning">· {{ failedText }}</span>
        </div>
        <p v-if="isVideoPage" class="mt-1.5 text-ui-muted">
          Keep this page open and do not click anything on it until every video has started.
        </p>
      </template>

      <template v-else>
        <div class="flex items-center gap-2 font-semibold" aria-live="polite">
          <span class="cmd-mono text-[13px]" :class="resultColor">{{ resultGlyph }}</span>
          <span class="flex-1 min-w-0">{{ resultTitle }}</span>
          <span v-if="result.failed > 0" class="cmd-mono font-normal text-ui-warning">
            {{ failedText }}
          </span>
        </div>
        <div class="flex gap-2 mt-2">
          <button
            v-if="result.completed > 0"
            class="cmd-secondary flex-1"
            type="button"
            @click="openDownloadsFolder"
          >
            <kbd class="cmd-kbd cmd-mono">O</kbd>
            Open folder
          </button>
          <button class="cmd-secondary flex-1" type="button" @click="dismissResult">
            <kbd class="cmd-kbd cmd-mono">{{ KEY_LABEL.ENTER }}</kbd>
            Done
          </button>
        </div>
      </template>
    </div>
  </template>
</template>

<script setup lang="ts">
import { ChevronRightIcon } from "@heroicons/vue/16/solid"
import { computed, ref, watch } from "vue"
import { Resource } from "@types"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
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
import { options } from "../../state"
import CommandKey from "./CommandKey.vue"
import CommandMeter from "./CommandMeter.vue"
import CommandReport from "./CommandReport.vue"
import CommandResourceRow from "./CommandResourceRow.vue"
import { KEY, KEY_LABEL, KeyBindings, useKeyBindings, withAlt, withMod, withShift } from "./keys"
import { CURSOR_ROW_ID } from "./ids"
import { useListCursor } from "./useListCursor"

const SKELETON_ROW_WIDTHS = ["58%", "44%", "67%", "51%", "38%"]
const UNNAMED_SECTION_LABEL = "Other"
const LIST_ID = "cmd-resource-list"
const PATH_SEPARATOR = " / "
const LIST_SEPARATOR = " · "
const NEXT_ROW = 1
const PREVIOUS_ROW = -1
const NEXT_TAB = 1
const PREVIOUS_TAB = -1
const SELECT_NEW_SHORTCUT = "Alt+N"
const SUCCESS_GLYPH = "✓"
const WARNING_GLYPH = "!"
const CANCELLED_GLYPH = "✗"

const props = defineProps<{ kind: ResourcePageKind }>()

const emit = defineEmits<{
  (e: "title", title: string): void
}>()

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
} = useResourcePage(props.kind, DESIGN_ID.COMMAND)
const { filter, search, sections, hasNamedSections, counts, visibleSelectionState } = selection
const { openURL, openDownloadsFolder } = useNavigation()

watch(courseName, (name) => emit("title", name))

const isVideoPage = props.kind === RESOURCE_PAGE_KIND.VIDEOSERVICE
const itemNoun = isVideoPage ? "video" : "file"
const searchPlaceholder = `Filter ${itemNoun}s…`
const listLabel = `${itemNoun}s on this page`
const emptyCountText = `0 ${itemNoun}s`
const emptyText = isVideoPage
  ? "Moodle Buddy found no video on this page."
  : "Moodle Buddy found no files or folders on this page."

const isEmpty = computed(() => counts.value.all === 0)
const isIdle = computed(() => phase.value === DOWNLOAD_PHASE.IDLE)
const isRunning = computed(() => phase.value === DOWNLOAD_PHASE.RUNNING)
const isSearching = computed(() => search.value !== "" && isIdle.value)

const searchInput = ref<HTMLInputElement>()
watch(searchInput, (input) => input?.focus())

const listElement = ref<HTMLElement>()
const rows = computed(() => sections.value.flatMap((section) => section.resources))
const { cursorItem, moveCursor, setCursor, isCursor } = useListCursor(rows, listElement)

function toggleCursorRow() {
  if (cursorItem.value !== undefined) {
    selection.toggle(cursorItem.value)
  }
}

function onRowClick(resource: Resource) {
  if (!isIdle.value) return

  setCursor(resource)
  selection.toggle(resource)
}

const hasNewActivities = computed(() => newActivities.value.length > 0)
const showsUpdates = computed(() => hasUpdates.value || hasNewActivities.value)
const newActivitiesText = computed(() => {
  const names = newActivities.value.map((activity) => activity.name).join(", ")
  const noun = newActivities.value.length === 1 ? "new activity" : "new activities"
  return `${newActivities.value.length} ${noun}: ${names}`
})
const updateSummary = computed(() => {
  const parts: string[] = []
  if (counts.value.new > 0) parts.push(`${counts.value.new} new`)
  if (counts.value.updated > 0) parts.push(`${counts.value.updated} updated`)
  if (parts.length === 0) return "New since last visit"
  return `${parts.join(LIST_SEPARATOR)} since last visit`
})

interface FilterTab {
  filter: ResourceFilter
  label: string
  count: number
  isActive: boolean
}

const filterTabs = computed<FilterTab[]>(() => {
  const candidates = [
    { filter: RESOURCE_FILTER.ALL, label: "all", count: counts.value.all },
    { filter: RESOURCE_FILTER.NEW, label: "new", count: counts.value.newOrUpdated },
    { filter: RESOURCE_FILTER.FILES, label: "files", count: counts.value.files },
    { filter: RESOURCE_FILTER.FOLDERS, label: "folders", count: counts.value.folders },
  ]
  const isAlwaysShown = (candidate: { filter: ResourceFilter }) =>
    candidate.filter === RESOURCE_FILTER.ALL
  const isUseful = (candidate: { count: number }) =>
    candidate.count > 0 && candidate.count < counts.value.all
  return candidates
    .filter((candidate) => isAlwaysShown(candidate) || isUseful(candidate))
    .map((candidate) => ({ ...candidate, isActive: candidate.filter === filter.value }))
})

function cycleFilter(steps: number) {
  const tabs = filterTabs.value
  const activeIndex = tabs.findIndex((tab) => tab.isActive)
  const nextIndex = (activeIndex + steps + tabs.length) % tabs.length
  filter.value = tabs[nextIndex].filter
}

function toggleAll() {
  selection.toggleVisible()
}

function getSectionSummary(section: ResourceSection): string {
  const selectedCount = section.resources.filter((resource) => resource.selected).length
  return `${selectedCount}/${section.resources.length}`
}

const selectedText = computed(() => `${counts.value.selected}/${counts.value.all} selected`)
const selectAllLabel = computed(() => {
  if (visibleSelectionState.value === SELECTION_STATE.ALL) return "none"
  return "all"
})
const downloadLabel = computed(() => {
  if (counts.value.selected === 0) return "Nothing selected"
  return `Download ${describeResources(selection.selected.value)}`
})

const showsNameOptions = computed(() => showsFileNameOptions.value && isIdle.value)
const fileNameChips = computed(() =>
  (Object.keys(FILE_NAME_OPTION_LABELS) as FileNameOptionKey[]).map((key) => ({
    key,
    label: FILE_NAME_OPTION_LABELS[key].toLowerCase(),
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

const progressCountText = computed(() => `${progress.value.completed}/${progress.value.attempted}`)
const runningText = computed(() => (progress.value.isPending ? "starting…" : "downloading…"))
const failedCount = computed(() => (isRunning.value ? progress.value.failed : result.value.failed))
const failedText = computed(() => `${failedCount.value} failed`)

const hasProblems = computed(() => result.value.failed > 0 || result.value.loginRequired)
const showsReport = computed(() => phase.value === DOWNLOAD_PHASE.FINISHED && hasProblems.value)
const resultTitle = computed(() => {
  const downloadedText = `${pluralize(result.value.completed, itemNoun)} downloaded`
  if (result.value.wasCancelled) return `Cancelled${LIST_SEPARATOR}${downloadedText}`
  return downloadedText
})
const resultGlyph = computed(() => {
  if (result.value.wasCancelled) return CANCELLED_GLYPH
  if (hasProblems.value) return WARNING_GLYPH
  return SUCCESS_GLYPH
})
const resultColor = computed(() => {
  if (result.value.wasCancelled) return "text-ui-subtle"
  if (hasProblems.value) return "text-ui-warning"
  return "text-ui-success"
})

function toggleCursorRowUnlessSearching(): boolean {
  if (search.value !== "") return false

  toggleCursorRow()
  return true
}

function clearSearch(): boolean {
  if (search.value === "") return false

  search.value = ""
  return true
}

function openFolderIfDownloaded(): boolean {
  if (result.value.completed === 0) return false

  openDownloadsFolder()
  return true
}

const idleBindings: KeyBindings = {
  [KEY.DOWN]: () => moveCursor(NEXT_ROW),
  [KEY.UP]: () => moveCursor(PREVIOUS_ROW),
  [KEY.SPACE]: toggleCursorRowUnlessSearching,
  [KEY.TAB]: () => cycleFilter(NEXT_TAB),
  [withShift(KEY.TAB)]: () => cycleFilter(PREVIOUS_TAB),
  [withMod(KEY.A)]: toggleAll,
  [withAlt(KEY.N)]: selection.selectNewOrUpdated,
  [KEY.ENTER]: startDownload,
  [KEY.ESCAPE]: clearSearch,
}
const runningBindings: KeyBindings = {
  [KEY.ESCAPE]: cancelDownload,
}
const finishedBindings: KeyBindings = {
  [KEY.ENTER]: dismissResult,
  [KEY.ESCAPE]: dismissResult,
  [KEY.O]: openFolderIfDownloaded,
}
const NO_BINDINGS: KeyBindings = {}

useKeyBindings(() => {
  if (isScanning.value || isEmpty.value) return NO_BINDINGS
  if (isRunning.value) return runningBindings
  if (isIdle.value) return idleBindings
  return finishedBindings
})
</script>

<template>
  <div v-if="isScanning" class="p-3 bg-ui-surface" aria-label="Scanning this page">
    <div class="flex items-center gap-2">
      <FolderIcon class="size-4 text-ui-border-strong" />
      <div class="ex-skeleton w-2/5"></div>
    </div>
    <div class="ex-children mt-1.5 py-1 space-y-2.5">
      <div
        v-for="width in SKELETON_ROW_WIDTHS"
        :key="width"
        class="ex-skeleton"
        :style="{ width }"
      ></div>
    </div>
  </div>

  <explorer-empty
    v-else-if="isEmpty"
    :icon="FolderOpenIcon"
    title="This folder would be empty"
    :text="emptyText"
  >
    <div v-if="hasNewActivities" class="text-[11.5px] text-ui-muted">{{ newActivitiesText }}</div>
  </explorer-empty>

  <template v-else>
    <explorer-path-bar :segments="pathSegments" />

    <section v-if="showsUpdates" class="ex-strip">
      <div class="flex items-baseline gap-3">
        <span class="flex-1 font-semibold">{{ updateSummary }}</span>
        <template v-if="hasUpdates">
          <button @click="selection.selectNewOrUpdated">Select these</button>
          <button @click="markAsSeen">Mark as seen</button>
        </template>
      </div>
      <div v-if="hasNewActivities" class="text-[11.5px] text-ui-muted">
        {{ newActivitiesText }}
      </div>
    </section>

    <div class="ex-toolbar">
      <div class="ex-search">
        <MagnifyingGlassIcon />
        <input v-model="search" type="search" :placeholder="searchPlaceholder" />
      </div>
      <div v-if="filterSegments.length > 1" class="ex-segments">
        <button
          v-for="segment in filterSegments"
          :key="segment.filter"
          :aria-pressed="segment.isActive"
          @click="filter = segment.filter"
        >
          {{ segment.label }}
        </button>
      </div>
      <template v-if="hasNamedSections">
        <button class="ex-tool" title="Expand all sections" @click="expandAll">
          <ChevronDoubleDownIcon class="size-4" />
        </button>
        <button class="ex-tool" title="Collapse all sections" @click="collapseAll">
          <ChevronDoubleUpIcon class="size-4" />
        </button>
      </template>
      <button
        v-if="showsFileNameOptions"
        class="ex-tool"
        title="File names"
        :aria-pressed="isNamesPanelOpen"
        @click="isNamesPanelOpen = !isNamesPanelOpen"
      >
        <TagIcon class="size-4" />
      </button>
    </div>

    <div v-if="showsNamesPanel" class="shrink-0 px-2.5 py-2 border-b border-ui-border">
      <div class="ex-heading">Put in front of every file name</div>
      <div class="grid grid-cols-2 gap-x-3 mt-1">
        <button
          v-for="option in nameSwitches"
          :key="option.key"
          class="ex-switch"
          role="switch"
          :aria-checked="option.isActive"
          @click="fileNameOptions[option.key] = !option.isActive"
        >
          <span class="ex-switch-track"><span class="ex-switch-thumb"></span></span>
          {{ option.label }}
        </button>
      </div>
      <div class="mt-1 text-[11.5px] text-ui-subtle">
        The folder layout is set in the
        <button class="underline ex-link" @click="openOptionsPage">options</button>
        .
      </div>
    </div>

    <div
      class="ex-tree ex-scroll"
      :class="treeClass"
      role="tree"
      aria-label="Files that will be saved"
      @keydown="moveTreeFocus"
    >
      <div
        class="ex-row"
        role="treeitem"
        tabindex="0"
        aria-expanded="true"
        @keydown.space.prevent="toggleVisible"
      >
        <explorer-tick
          :state="selection.visibleSelectionState.value"
          :disabled="isLocked"
          label="Everything shown"
          @toggle="toggleVisible"
        />
        <FolderOpenIcon class="size-4 shrink-0 text-ui-muted" />
        <span class="ex-name font-semibold">{{ rootName }}</span>
        <span class="ex-count">{{ rootCountText }}</span>
      </div>

      <div class="ex-children" role="group">
        <div v-if="treeSections.length === 0" class="px-2 py-5 text-center text-ui-muted">
          Nothing matches.
          <button class="underline ex-link" @click="selection.resetView">Show everything</button>
        </div>

        <template v-for="treeSection in treeSections" :key="treeSection.key">
          <div
            v-if="treeSection.showsRow"
            class="ex-row"
            role="treeitem"
            tabindex="0"
            :aria-expanded="treeSection.isOpen"
            @click="toggleCollapsed(treeSection.key)"
            @keydown.space.prevent="toggleSection(treeSection.section)"
            @keydown.right.prevent="setCollapsed(treeSection.key, false)"
            @keydown.left.prevent="setCollapsed(treeSection.key, true)"
          >
            <ChevronRightIcon class="ex-chevron" :class="treeSection.chevronClass" />
            <explorer-tick
              :state="treeSection.state"
              :disabled="isLocked"
              :label="treeSection.name"
              @toggle="toggleSection(treeSection.section)"
            />
            <FolderIcon v-if="treeSection.isFolder" class="size-4 shrink-0 text-ui-muted" />
            <span class="ex-name" :class="treeSection.nameClass">{{ treeSection.name }}</span>
            <span class="ex-count">{{ treeSection.countText }}</span>
          </div>

          <div v-if="treeSection.isOpen" :class="treeSection.childrenClass" role="group">
            <explorer-file-row
              v-for="file in treeSection.files"
              :key="file.resource.href"
              :resource="file.resource"
              :file-name="file.fileName"
              :is-zipped="isZippingFolders"
              :is-failed="file.isFailed"
              :disabled="isLocked"
              @toggle="toggleResource(file.resource)"
              @open="openURL(file.resource.href)"
            />
          </div>
        </template>
      </div>
    </div>

    <div class="ex-statusbar ex-scroll">
      <div v-if="phase === DOWNLOAD_PHASE.IDLE" class="flex items-center gap-3">
        <div class="flex-1 min-w-0">
          <div class="font-semibold">{{ selectionText }}</div>
          <div class="text-[11.5px] text-ui-subtle truncate">{{ destinationText }}</div>
        </div>
        <button
          class="ex-button ex-button-primary"
          data-testid="download-button"
          :disabled="!canDownload"
          @click="startDownload"
        >
          <ArrowDownTrayIcon class="size-3.5" />
          Download
        </button>
      </div>

      <div v-else-if="isDownloadRunning" aria-live="polite">
        <div class="flex items-center gap-3">
          <div class="flex-1 min-w-0">
            <div class="font-semibold">{{ runningText }}</div>
            <div class="ex-progress mt-1.5">
              <div :style="{ width: `${progress.percent}%` }"></div>
            </div>
          </div>
          <button class="ex-button" @click="cancelDownload">Cancel</button>
        </div>
        <div v-if="progress.failed > 0" class="mt-1 text-[11.5px] text-ui-warning">
          {{ runningFailedText }}
        </div>
        <p v-if="isVideoPage" class="mt-1.5 text-[11.5px] text-ui-muted">
          Keep this page open and do not click anything on it until every video has started. Many
          videos at once can be slow.
        </p>
      </div>

      <div v-else>
        <explorer-problems :result="result" />
        <div class="flex items-center gap-2">
          <component :is="resultIcon" class="size-5 shrink-0" :class="resultIconClass" />
          <div class="flex-1 min-w-0">
            <div class="font-semibold">{{ resultTitle }}</div>
            <div class="text-[11.5px] text-ui-subtle truncate">{{ destinationText }}</div>
          </div>
          <button class="ex-button" @click="dismissResult">Done</button>
          <button
            v-if="result.completed > 0"
            class="ex-button ex-button-primary"
            @click="openDownloadsFolder"
          >
            <FolderOpenIcon class="size-3.5" />
            Show in folder
          </button>
        </div>
      </div>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, ref } from "vue"
import {
  ArrowDownTrayIcon,
  ChevronDoubleDownIcon,
  ChevronDoubleUpIcon,
  ChevronRightIcon,
  FolderIcon,
  FolderOpenIcon,
  MagnifyingGlassIcon,
  TagIcon,
} from "@heroicons/vue/16/solid"
import { CheckCircleIcon, ExclamationTriangleIcon, XCircleIcon } from "@heroicons/vue/20/solid"
import { Resource } from "@types"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { DESIGN_ID } from "../meta"
import useNavigation from "../../composables/useNavigation"
import { describeResources } from "../../core/labels"
import { getFolders, getPathPreview, PathContext } from "../../core/pathPreview"
import { pluralize } from "../../core/progress"
import {
  getSelectionState,
  RESOURCE_FILTER,
  ResourceFilter,
  ResourceSection,
  SelectionState,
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
import ExplorerEmpty from "./ExplorerEmpty.vue"
import ExplorerFileRow from "./ExplorerFileRow.vue"
import ExplorerPathBar from "./ExplorerPathBar.vue"
import ExplorerProblems from "./ExplorerProblems.vue"
import ExplorerTick from "./ExplorerTick.vue"
import { moveTreeFocus } from "./treeKeys"

const SKELETON_ROW_WIDTHS = ["58%", "44%", "67%", "51%", "38%", "62%"]
const DOWNLOADS_FOLDER = "Downloads"
const PATH_SEPARATOR = "/"
const SECTION_FOLDER_STRUCTURE = "CourseSectionFile"
const UNNAMED_SECTION_LABEL = "Without section"
const LOCKED_TREE_CLASS = "ex-tree-locked"
const OPEN_CHEVRON_CLASS = "ex-chevron-open"
const NESTED_CHILDREN_CLASS = "ex-children ml-[11px]"
const HEADING_CLASS = "ex-heading"

const props = defineProps<{ kind: ResourcePageKind }>()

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
} = useResourcePage(props.kind, DESIGN_ID.EXPLORER)
const { filter, search, sections, hasNamedSections, counts, visible, isFiltered } = selection
const { openURL, openOptionsPage, openDownloadsFolder } = useNavigation()

const isVideoPage = props.kind === RESOURCE_PAGE_KIND.VIDEOSERVICE
const isEmpty = computed(() => counts.value.all === 0)
const emptyText = isVideoPage
  ? "Moodle Buddy found no video on this page."
  : "Moodle Buddy found no files or folders on this page."
const searchPlaceholder = isVideoPage ? "Search videos" : "Search files"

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
  return `${parts.join(" · ")} since last visit`
})

const folderOptions = computed(() => options.value ?? defaultExtensionOptions)
const isZippingFolders = computed(() => folderOptions.value.downloadFolderAsZip)
const hasSectionFolders = computed(
  () => folderOptions.value.folderStructure === SECTION_FOLDER_STRUCTURE
)
const pathContext = computed<PathContext>(() => ({
  courseName: courseName.value,
  courseShortcut: courseShortcut.value,
  fileNameOptions,
  folderOptions: folderOptions.value,
}))

const pathSegments = computed(() => {
  const anyResource = selection.downloadable.value[0]
  if (anyResource === undefined) return [DOWNLOADS_FOLDER]

  const resourceWithoutSection = { ...anyResource, section: "" }
  return [DOWNLOADS_FOLDER, ...getFolders(resourceWithoutSection, pathContext.value)]
})
const rootName = computed(() => pathSegments.value[pathSegments.value.length - 1])
const destinationText = computed(() => `→ ${pathSegments.value.join(PATH_SEPARATOR)}`)
const rootCountText = computed(() => {
  const countText = `${counts.value.selected}/${counts.value.all}`
  if (!isFiltered.value) return countText
  return `${countText} · ${visible.value.length} shown`
})

const filterSegments = computed(() => {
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

const isNamesPanelOpen = ref(true)
const showsNamesPanel = computed(() => showsFileNameOptions.value && isNamesPanelOpen.value)
const nameSwitches = computed(() =>
  (Object.keys(FILE_NAME_OPTION_LABELS) as FileNameOptionKey[]).map((key) => ({
    key,
    label: FILE_NAME_OPTION_LABELS[key],
    isActive: fileNameOptions[key],
  }))
)

const isDownloadRunning = computed(() => phase.value === DOWNLOAD_PHASE.RUNNING)
const isLocked = isDownloadRunning
const treeClass = computed(() => (isLocked.value ? LOCKED_TREE_CLASS : ""))

const collapsedKeys = ref(new Set<string>())
const isSearching = computed(() => search.value !== "")

function setCollapsed(key: string, isCollapsed: boolean) {
  if (isCollapsed) {
    collapsedKeys.value.add(key)
    return
  }
  collapsedKeys.value.delete(key)
}

function toggleCollapsed(key: string) {
  setCollapsed(key, !collapsedKeys.value.has(key))
}

function expandAll() {
  collapsedKeys.value.clear()
}

function collapseAll() {
  collapsedKeys.value = new Set(sections.value.map((section) => section.key))
}

const failedNames = computed(() => {
  if (phase.value !== DOWNLOAD_PHASE.FINISHED) return new Set<string>()
  return new Set(result.value.failures.map((failure) => failure.name))
})

interface TreeFile {
  resource: Resource
  fileName: string
  isFailed: boolean
}

interface TreeSection {
  key: string
  section: ResourceSection
  name: string
  isFolder: boolean
  showsRow: boolean
  isOpen: boolean
  state: SelectionState
  countText: string
  chevronClass: string
  nameClass: string
  childrenClass: string
  files: TreeFile[]
}

function toTreeFile(resource: Resource): TreeFile {
  return {
    resource,
    fileName: getPathPreview(resource, pathContext.value).fileName,
    isFailed: failedNames.value.has(resource.name),
  }
}

function getSectionName(section: ResourceSection, isFolder: boolean): string {
  if (section.name === "") return UNNAMED_SECTION_LABEL
  if (!isFolder) return section.name

  const folders = getFolders(section.resources[0], pathContext.value)
  return folders[folders.length - 1]
}

function toTreeSection(section: ResourceSection): TreeSection {
  const isFolder = hasSectionFolders.value && section.name !== ""
  const showsRow = hasNamedSections.value
  const isOpen = !showsRow || isSearching.value || !collapsedKeys.value.has(section.key)
  const selectedCount = section.resources.filter((resource) => resource.selected).length
  return {
    key: section.key,
    section,
    name: getSectionName(section, isFolder),
    isFolder,
    showsRow,
    isOpen,
    state: getSelectionState(section.resources),
    countText: `${selectedCount}/${section.resources.length}`,
    chevronClass: isOpen ? OPEN_CHEVRON_CLASS : "",
    nameClass: isFolder ? "" : HEADING_CLASS,
    childrenClass: showsRow ? NESTED_CHILDREN_CLASS : "",
    files: section.resources.map(toTreeFile),
  }
}

const treeSections = computed(() => sections.value.map(toTreeSection))

function toggleVisible() {
  if (isLocked.value) return
  selection.toggleVisible()
}

function toggleSection(section: ResourceSection) {
  if (isLocked.value) return
  selection.toggleSection(section)
}

function toggleResource(resource: Resource) {
  if (isLocked.value) return
  selection.toggle(resource)
}

const selectionText = computed(() => {
  if (counts.value.selected === 0) return "Nothing selected"
  return `${describeResources(selection.selected.value)} selected`
})

const runningText = computed(() => {
  if (progress.value.isPending) return "Starting download…"
  return `Saving ${progress.value.completed} of ${progress.value.attempted}`
})
const runningFailedText = computed(
  () => `${pluralize(progress.value.failed, "file")} did not arrive`
)

const hasProblems = computed(() => result.value.failed > 0 || result.value.loginRequired)
const resultTitle = computed(() => {
  const savedText = `${pluralize(result.value.completed, "file")} saved`
  if (result.value.wasCancelled) return `Cancelled · ${savedText}`
  if (result.value.failed > 0) return `${savedText} · ${result.value.failed} missing`
  return savedText
})
const resultIcon = computed(() => {
  if (result.value.wasCancelled) return XCircleIcon
  if (hasProblems.value) return ExclamationTriangleIcon
  return CheckCircleIcon
})
const resultIconClass = computed(() => {
  if (result.value.wasCancelled) return "text-ui-subtle"
  if (hasProblems.value) return "text-ui-warning"
  return "text-ui-success"
})
</script>

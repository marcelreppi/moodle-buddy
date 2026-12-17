<template>
  <div v-if="isScanning" class="cmd-screen" aria-live="polite">
    <div class="cmd-mono text-ui-muted">
      {{ scanText }}
      <span class="cmd-caret"></span>
    </div>
    <command-meter class="mt-3" :percent="scanPercent" />
    <div class="mt-4 space-y-3">
      <div
        v-for="width in SKELETON_ROW_WIDTHS"
        :key="width"
        class="cmd-skeleton"
        :style="{ width }"
      ></div>
    </div>
  </div>

  <div v-else-if="courses.length === 0" class="cmd-screen">
    <div class="cmd-mono text-ui-subtle">0 courses</div>
    <div class="mt-2 text-[14px] font-semibold">No courses found</div>
    <p class="mt-0.5 text-ui-muted">
      Moodle Buddy reads the courses that this page shows. Make sure your course overview is
      visible, then reload the page.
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
        aria-label="Filter courses"
        placeholder="Filter courses…"
        :aria-controls="LIST_ID"
        :aria-activedescendant="CURSOR_ROW_ID"
      />
      <command-key :keys="promptKey" :label="promptKeyLabel" @click="onPromptKeyClick" />
    </div>

    <div class="cmd-banner flex items-center gap-2" :class="bannerClasses" @mousedown.prevent>
      <span v-if="hasUpdates" class="cmd-dot"></span>
      <span v-else class="cmd-mono text-ui-success">✓</span>
      <span class="flex-1 min-w-0">
        <span class="font-medium">{{ summaryTitle }}</span>
        <span class="text-ui-muted">{{ summaryDetails }}</span>
      </span>
      <button
        v-if="hasUpdates"
        class="cmd-text-button cmd-mono"
        type="button"
        aria-keyshortcuts="Shift+S"
        @click="markAllAsSeen"
      >
        {{ KEY_LABEL.SHIFT_S }} mark all seen
      </button>
    </div>

    <div
      class="flex items-center shrink-0 h-[22px] pl-[34px] pr-2 cmd-mono text-ui-subtle border-b border-ui-border"
      aria-hidden="true"
    >
      <span class="flex-1">course</span>
      <span class="w-9 text-right">new</span>
      <span class="w-9 text-right">act</span>
      <span class="w-11 text-right">files</span>
    </div>

    <div
      :id="LIST_ID"
      ref="listElement"
      class="cmd-list cmd-scroll"
      role="listbox"
      aria-label="Your courses"
      @mousedown.prevent
    >
      <div v-if="shownCourses.length === 0" class="px-3 py-6 text-center text-ui-muted">
        No course matches “{{ search }}”
      </div>
      <command-course-row
        v-for="course in shownCourses"
        :key="course.link"
        :course="course"
        :is-cursor="isCursor(course)"
        :is-expanded="isExpanded(course)"
        @select="onRowClick(course)"
      />
    </div>

    <div class="cmd-bar" @mousedown.prevent>
      <button
        class="cmd-primary w-full"
        type="button"
        data-testid="download-button"
        :aria-keyshortcuts="primaryShortcut"
        :disabled="isDownloading"
        @click="runPrimaryAction"
      >
        <kbd class="cmd-kbd cmd-mono">{{ primaryKey }}</kbd>
        <span class="truncate">{{ primaryLabel }}</span>
      </button>
      <div class="cmd-hints mt-2">
        <command-key
          :keys="KEY_LABEL.ENTER"
          :label="enterLabel"
          :disabled="!canDownloadCursorCourse"
          @click="downloadCursorCourse"
        />
        <command-key
          keys="D"
          label="course"
          :disabled="!canDownloadWholeCourse"
          @click="downloadWholeCursorCourse"
        />
        <command-key keys="O" label="open" @click="openCursorCourse" />
        <command-key
          keys="S"
          label="seen"
          :disabled="!cursorHasUpdates"
          @click="markCursorCourseAsSeen"
        />
        <command-key
          :keys="KEY_LABEL.EXPAND"
          label="details"
          :disabled="!cursorHasUpdates"
          @click="toggleCursorCourse"
        />
        <command-key
          v-if="newResourceCount > 0"
          :keys="KEY_LABEL.SHIFT_A"
          label="everything"
          :disabled="isDownloading"
          @click="downloadAll"
        />
      </div>
    </div>
  </template>
</template>

<script setup lang="ts">
import { ChevronRightIcon } from "@heroicons/vue/16/solid"
import { computed, ref } from "vue"
import { matchesSearch } from "@shared/resourceHelpers"
import { sendEvent } from "@shared/helpers"
import { DESIGN_ID } from "../meta"
import useNavigation from "../../composables/useNavigation"
import { getPercent, pluralize } from "../../core/progress"
import { DashboardCourse, useDashboard } from "../../core/useDashboard"
import { options } from "../../state"
import CommandCourseRow from "./CommandCourseRow.vue"
import CommandKey from "./CommandKey.vue"
import CommandMeter from "./CommandMeter.vue"
import { CURSOR_ROW_ID } from "./ids"
import { KEY, KEY_LABEL, KeyBindings, useKeyBindings, withShift } from "./keys"
import { useListCursor } from "./useListCursor"

const SKELETON_ROW_WIDTHS = ["64%", "48%", "58%", "41%"]
const LIST_ID = "cmd-course-list"
const LIST_SEPARATOR = " · "
const NEXT_ROW = 1
const PREVIOUS_ROW = -1
const DOWNLOAD_NEW_KEY = "A"
const DOWNLOAD_NEW_SHORTCUT = "A"
const DOWNLOAD_EVERYTHING_SHORTCUT = "Shift+A"
const UPDATES_BANNER = ""
const QUIET_BANNER = "!bg-ui-surface"

const {
  isScanning,
  scanProgress,
  courses,
  coursesWithUpdates,
  newResourceCount,
  newActivityCount,
  isDownloading,
  isQueueRunning,
  downloadCourse,
  downloadNew,
  downloadAll,
  downloadAllNew,
  markAsSeen,
  markAllAsSeen,
} = useDashboard(DESIGN_ID.COMMAND)
const { openCoursePage } = useNavigation()

const scanText = computed(() => {
  const { completed, total } = scanProgress.value
  if (total === 0) return "looking for your courses"
  return `scanning course ${Math.min(completed + 1, total)}/${total}`
})
const scanPercent = computed(() => {
  const { completed, total } = scanProgress.value
  if (total === 0) return 0
  return getPercent(completed, total)
})

const search = ref("")
const searchInput = ref<HTMLInputElement>()
const isSearching = computed(() => search.value !== "")
const shownCourses = computed(() =>
  courses.value.filter((course) => !isSearching.value || matchesSearch(course.name, search.value))
)

const listElement = ref<HTMLElement>()
const {
  cursorItem: cursorCourse,
  moveCursor,
  setCursor,
  isCursor,
} = useListCursor(shownCourses, listElement)

const expandedLinks = ref(new Set<string>())
const expandsUpdatesByDefault = options.value?.alwaysShowDetails ?? false
const collapsedLinks = ref(new Set<string>())

function isExpanded(course: DashboardCourse): boolean {
  if (expandsUpdatesByDefault) return !collapsedLinks.value.has(course.link)
  return expandedLinks.value.has(course.link)
}

function setExpanded(course: DashboardCourse, isNowExpanded: boolean) {
  const wasExpanded = isExpanded(course)
  if (isNowExpanded) {
    expandedLinks.value.add(course.link)
    collapsedLinks.value.delete(course.link)
  } else {
    expandedLinks.value.delete(course.link)
    collapsedLinks.value.add(course.link)
  }
  if (isNowExpanded && !wasExpanded) {
    sendEvent("show-details-dashboard-page", true)
  }
}

function toggleExpanded(course: DashboardCourse) {
  if (course.hasUpdates) {
    setExpanded(course, !isExpanded(course))
  }
}

function onRowClick(course: DashboardCourse) {
  setCursor(course)
  toggleExpanded(course)
}

const hasUpdates = computed(() => coursesWithUpdates.value.length > 0)
const bannerClasses = computed(() => (hasUpdates.value ? UPDATES_BANNER : QUIET_BANNER))
const summaryTitle = computed(() => {
  if (!hasUpdates.value) return "Up to date"
  const updateCount = newResourceCount.value + newActivityCount.value
  const courseText = pluralize(coursesWithUpdates.value.length, "course")
  return `${pluralize(updateCount, "update")} in ${courseText}`
})
const summaryDetails = computed(() => {
  if (!hasUpdates.value) {
    return `${LIST_SEPARATOR}nothing new in ${pluralize(courses.value.length, "course")}`
  }
  const parts: string[] = [""]
  if (newResourceCount.value > 0) parts.push(pluralize(newResourceCount.value, "file"))
  if (newActivityCount.value > 0) {
    parts.push(pluralize(newActivityCount.value, "activity", "activities"))
  }
  return parts.join(LIST_SEPARATOR)
})

const hasNewFiles = computed(() => newResourceCount.value > 0)
const primaryKey = computed(() => (hasNewFiles.value ? DOWNLOAD_NEW_KEY : KEY_LABEL.SHIFT_A))
const primaryShortcut = computed(() =>
  hasNewFiles.value ? DOWNLOAD_NEW_SHORTCUT : DOWNLOAD_EVERYTHING_SHORTCUT
)
const primaryLabel = computed(() => {
  if (hasNewFiles.value) return `Download ${pluralize(newResourceCount.value, "new file")}`
  return `Download all files of ${pluralize(courses.value.length, "course")}`
})

function downloadAllNewUnlessBusy(): boolean {
  if (isDownloading.value || !hasNewFiles.value) return false

  downloadAllNew()
  return true
}

function downloadAllUnlessBusy(): boolean {
  if (isDownloading.value) return false

  downloadAll()
  return true
}

function runPrimaryAction() {
  if (hasNewFiles.value) {
    downloadAllNewUnlessBusy()
    return
  }
  downloadAllUnlessBusy()
}

const cursorHasUpdates = computed(() => cursorCourse.value?.hasUpdates ?? false)
const cursorNewFileCount = computed(() => cursorCourse.value?.newResources.length ?? 0)
const cursorFileCount = computed(() => cursorCourse.value?.resources.length ?? 0)
const isCursorCourseBusy = computed(
  () => isQueueRunning.value || cursorCourse.value?.download !== undefined
)
const canDownloadWholeCourse = computed(
  () => !isCursorCourseBusy.value && cursorFileCount.value > 0
)
const canDownloadCursorCourse = canDownloadWholeCourse
const enterLabel = computed(() => {
  if (cursorNewFileCount.value > 0) return `get ${cursorNewFileCount.value} new`
  if (cursorFileCount.value > 0) return `get all ${cursorFileCount.value}`
  return "no files"
})

function downloadWholeCursorCourse(): boolean {
  if (cursorCourse.value === undefined || !canDownloadWholeCourse.value) return false

  downloadCourse(cursorCourse.value)
  return true
}

function downloadCursorCourse(): boolean {
  if (cursorCourse.value === undefined || !canDownloadCursorCourse.value) return false
  if (cursorNewFileCount.value === 0) return downloadWholeCursorCourse()

  downloadNew(cursorCourse.value)
  return true
}

function openCursorCourse() {
  if (cursorCourse.value !== undefined) {
    openCoursePage(cursorCourse.value.link)
  }
}

function markCursorCourseAsSeen() {
  if (cursorCourse.value?.hasUpdates) {
    markAsSeen(cursorCourse.value)
  }
}

function toggleCursorCourse() {
  if (cursorCourse.value !== undefined) {
    toggleExpanded(cursorCourse.value)
  }
}

function expandCursorCourse() {
  if (cursorCourse.value?.hasUpdates) {
    setExpanded(cursorCourse.value, true)
  }
}

function collapseCursorCourse() {
  if (cursorCourse.value !== undefined) {
    setExpanded(cursorCourse.value, false)
  }
}

function focusSearch() {
  searchInput.value?.focus()
}

function leaveSearch(): boolean {
  const isInSearch = document.activeElement === searchInput.value
  if (!isSearching.value && !isInSearch) return false

  search.value = ""
  searchInput.value?.blur()
  return true
}

const promptKey = computed(() => (isSearching.value ? KEY_LABEL.ESCAPE : KEY_LABEL.SLASH))
const promptKeyLabel = computed(() => (isSearching.value ? "clear" : "filter"))

function onPromptKeyClick() {
  if (isSearching.value) {
    leaveSearch()
    return
  }
  focusSearch()
}

const alwaysBindings: KeyBindings = {
  [KEY.DOWN]: () => moveCursor(NEXT_ROW),
  [KEY.UP]: () => moveCursor(PREVIOUS_ROW),
  [KEY.ENTER]: downloadCursorCourse,
  [KEY.ESCAPE]: leaveSearch,
}
const listBindings: KeyBindings = {
  ...alwaysBindings,
  [KEY.SLASH]: focusSearch,
  [KEY.RIGHT]: expandCursorCourse,
  [KEY.LEFT]: collapseCursorCourse,
  [KEY.SPACE]: toggleCursorCourse,
  [KEY.A]: downloadAllNewUnlessBusy,
  [withShift(KEY.A)]: downloadAllUnlessBusy,
  [KEY.D]: downloadWholeCursorCourse,
  [KEY.O]: openCursorCourse,
  [KEY.S]: markCursorCourseAsSeen,
  [withShift(KEY.S)]: markAllAsSeen,
}
const NO_BINDINGS: KeyBindings = {}

useKeyBindings((isTyping) => {
  if (isScanning.value || courses.value.length === 0) return NO_BINDINGS
  return isTyping ? alwaysBindings : listBindings
})
</script>

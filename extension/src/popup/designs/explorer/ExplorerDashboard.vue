<template>
  <div v-if="isScanning" class="flex flex-col min-h-0" aria-live="polite">
    <explorer-path-bar :segments="pathSegments" />
    <div class="p-3 bg-ui-surface">
      <div class="font-semibold">{{ scanText }}</div>
      <div class="ex-progress mt-2">
        <div :style="{ width: `${scanPercent}%` }"></div>
      </div>
      <div class="mt-4 space-y-3">
        <div v-for="width in SKELETON_ROW_WIDTHS" :key="width" class="flex items-center gap-2">
          <FolderIcon class="size-4 text-ui-border-strong" />
          <div class="ex-skeleton" :style="{ width }"></div>
        </div>
      </div>
    </div>
  </div>

  <explorer-empty
    v-else-if="courses.length === 0"
    :icon="FolderOpenIcon"
    title="No course folders found"
    text="Moodle Buddy reads the courses that this page shows. Make sure your course overview is visible, then reload the page."
  />

  <template v-else>
    <explorer-path-bar :segments="pathSegments" />

    <section v-if="hasUpdates" class="ex-strip flex items-center gap-3">
      <div class="flex-1 min-w-0">
        <div class="font-semibold">{{ updateSummary }}</div>
        <div class="text-[11.5px] text-ui-muted">{{ updateDetails }}</div>
      </div>
      <button @click="markAllAsSeen">Mark all as seen</button>
    </section>
    <section v-else class="ex-strip ex-strip-quiet flex items-center gap-1.5">
      <CheckCircleIcon class="size-4 text-ui-success" />
      <span class="font-semibold">Up to date</span>
      <span class="text-ui-muted">{{ quietSummary }}</span>
    </section>

    <div class="ex-toolbar">
      <div class="ex-search">
        <MagnifyingGlassIcon />
        <input v-model="search" type="search" placeholder="Search courses" />
      </div>
      <button
        class="ex-switch shrink-0"
        role="switch"
        :aria-checked="onlyNew"
        :disabled="isDownloading"
        @click="onlyNew = !onlyNew"
      >
        <span class="ex-switch-track"><span class="ex-switch-thumb"></span></span>
        Only new files
      </button>
    </div>

    <div
      class="ex-tree ex-scroll"
      role="tree"
      aria-label="Courses that will be saved"
      @keydown="moveTreeFocus"
    >
      <div
        class="ex-row"
        role="treeitem"
        tabindex="0"
        aria-expanded="true"
        @keydown.space.prevent="toggleAll"
      >
        <explorer-tick
          :state="allTickState"
          :disabled="isDownloading"
          label="All courses"
          @toggle="toggleAll"
        />
        <FolderOpenIcon class="size-4 shrink-0 text-ui-muted" />
        <span class="ex-name font-semibold">{{ rootName }}</span>
        <span class="ex-count">{{ rootCountText }}</span>
      </div>

      <div class="ex-children" role="group">
        <div v-if="visibleCourses.length === 0" class="px-2 py-5 text-center text-ui-muted">
          No course matches.
          <button class="underline ex-link" @click="search = ''">Show all</button>
        </div>
        <explorer-course-row
          v-for="course in visibleCourses"
          :key="course.link"
          :course="course"
          :is-ticked="tickedLinks.has(course.link)"
          :can-tick="canTick(course)"
          :is-expanded="expandedLinks.has(course.link)"
          :only-new="onlyNew"
          :disabled="isQueueRunning"
          @tick="toggleTick(course)"
          @expand="(isExpanded) => setExpanded(course, isExpanded)"
          @download="downloadOne(course)"
          @mark-as-seen="markAsSeen(course)"
          @open="openCoursePage(course.link)"
          @dismiss="dismissResult(course)"
        />
      </div>
    </div>

    <div class="ex-statusbar">
      <div class="flex items-center gap-3">
        <div class="flex-1 min-w-0">
          <div class="font-semibold">{{ statusText }}</div>
          <div class="text-[11.5px] text-ui-subtle truncate">{{ destinationText }}</div>
        </div>
        <button
          class="ex-button ex-button-primary"
          data-testid="download-button"
          :disabled="!canDownload"
          @click="downloadChosen"
        >
          <ArrowDownTrayIcon class="size-3.5" />
          Download
        </button>
      </div>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue"
import {
  ArrowDownTrayIcon,
  CheckCircleIcon,
  FolderIcon,
  FolderOpenIcon,
  MagnifyingGlassIcon,
} from "@heroicons/vue/16/solid"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { matchesSearch } from "@shared/resourceHelpers"
import { DESIGN_ID } from "../meta"
import useNavigation from "../../composables/useNavigation"
import { getPercent, pluralize } from "../../core/progress"
import { SELECTION_STATE, SelectionState } from "../../core/selection"
import { DashboardCourse, useDashboard } from "../../core/useDashboard"
import { options } from "../../state"
import ExplorerCourseRow from "./ExplorerCourseRow.vue"
import ExplorerEmpty from "./ExplorerEmpty.vue"
import ExplorerPathBar from "./ExplorerPathBar.vue"
import ExplorerTick from "./ExplorerTick.vue"
import { moveTreeFocus } from "./treeKeys"

const SKELETON_ROW_WIDTHS = ["62%", "48%", "56%", "41%"]
const DOWNLOADS_FOLDER = "Downloads"
const MOODLE_FOLDER = "Moodle"
const PATH_SEPARATOR = "/"
const LIST_SEPARATOR = " · "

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
  downloadCourses,
  markAsSeen,
  markAllAsSeen,
  dismissResult,
} = useDashboard(DESIGN_ID.EXPLORER)
const { openCoursePage } = useNavigation()

const search = ref("")
const onlyNew = ref(false)
const tickedLinks = ref(new Set<string>())
const expandedLinks = ref(new Set<string>())

const folderOptions = computed(() => options.value ?? defaultExtensionOptions)
const pathSegments = computed(() => {
  if (folderOptions.value.saveToMoodleFolder) return [DOWNLOADS_FOLDER, MOODLE_FOLDER]
  return [DOWNLOADS_FOLDER]
})
const rootName = computed(() => pathSegments.value[pathSegments.value.length - 1])
const destinationText = computed(() => `→ ${pathSegments.value.join(PATH_SEPARATOR)}`)

const scanText = computed(() => {
  const { completed, total } = scanProgress.value
  if (total === 0) return "Looking for your courses…"
  return `Reading course ${Math.min(completed + 1, total)} of ${total}…`
})
const scanPercent = computed(() => {
  const { completed, total } = scanProgress.value
  if (total === 0) return 0
  return getPercent(completed, total)
})

const hasUpdates = computed(() => coursesWithUpdates.value.length > 0)
const updateSummary = computed(() => {
  const updateCount = newResourceCount.value + newActivityCount.value
  const courseText = pluralize(coursesWithUpdates.value.length, "course")
  return `${pluralize(updateCount, "update")} in ${courseText}`
})
const updateDetails = computed(() => {
  const parts: string[] = []
  if (newResourceCount.value > 0) parts.push(pluralize(newResourceCount.value, "new file"))
  if (newActivityCount.value > 0) {
    parts.push(pluralize(newActivityCount.value, "new activity", "new activities"))
  }
  return parts.join(LIST_SEPARATOR)
})
const quietSummary = computed(() => `· nothing new in ${pluralize(courses.value.length, "course")}`)

function getDownloadCount(course: DashboardCourse): number {
  return onlyNew.value ? course.newResources.length : course.resources.length
}

function canTick(course: DashboardCourse): boolean {
  return getDownloadCount(course) > 0
}

function selectDefaults() {
  onlyNew.value = newResourceCount.value > 0
  tickedLinks.value = new Set(courses.value.filter(canTick).map((course) => course.link))
  const showsAllDetails = options.value?.alwaysShowDetails ?? false
  const expandedCourses = showsAllDetails ? courses.value : coursesWithUpdates.value
  expandedLinks.value = new Set(expandedCourses.map((course) => course.link))
}

watch(isScanning, (isStillScanning) => {
  if (!isStillScanning) selectDefaults()
})

const visibleCourses = computed(() =>
  courses.value.filter((course) => search.value === "" || matchesSearch(course.name, search.value))
)
const tickableCourses = computed(() => courses.value.filter(canTick))
const chosenCourses = computed(() =>
  tickableCourses.value.filter((course) => tickedLinks.value.has(course.link))
)
const chosenFileCount = computed(() =>
  chosenCourses.value.reduce((sum, course) => sum + getDownloadCount(course), 0)
)

const allTickState = computed<SelectionState>(() => {
  if (chosenCourses.value.length === 0) return SELECTION_STATE.NONE
  if (chosenCourses.value.length === tickableCourses.value.length) return SELECTION_STATE.ALL
  return SELECTION_STATE.SOME
})
const rootCountText = computed(() => `${chosenCourses.value.length}/${courses.value.length}`)

function toggleTick(course: DashboardCourse) {
  if (isDownloading.value || !canTick(course)) return

  if (tickedLinks.value.has(course.link)) {
    tickedLinks.value.delete(course.link)
    return
  }
  tickedLinks.value.add(course.link)
}

function toggleAll() {
  if (isDownloading.value) return

  const isEverythingTicked = allTickState.value === SELECTION_STATE.ALL
  const linksToTick = isEverythingTicked ? [] : tickableCourses.value.map((course) => course.link)
  tickedLinks.value = new Set(linksToTick)
}

function setExpanded(course: DashboardCourse, isExpanded: boolean) {
  if (isExpanded) {
    expandedLinks.value.add(course.link)
    return
  }
  expandedLinks.value.delete(course.link)
}

function downloadOne(course: DashboardCourse) {
  const hasNewFiles = course.newResources.length > 0
  if (onlyNew.value && hasNewFiles) {
    downloadNew(course)
    return
  }
  downloadCourse(course)
}

const canDownload = computed(() => !isDownloading.value && chosenCourses.value.length > 0)
const statusText = computed(() => {
  if (isDownloading.value) return "Saving one course after the other…"
  if (chosenCourses.value.length === 0) return "No course selected"

  const fileNoun = onlyNew.value ? "new file" : "file"
  const courseText = pluralize(chosenCourses.value.length, "course")
  return `${courseText}${LIST_SEPARATOR}${pluralize(chosenFileCount.value, fileNoun)}`
})

function downloadChosen() {
  downloadCourses(chosenCourses.value, onlyNew.value)
}
</script>

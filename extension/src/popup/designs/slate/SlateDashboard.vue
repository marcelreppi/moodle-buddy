<template>
  <div v-if="isScanning" class="p-3" aria-live="polite">
    <div class="font-semibold">{{ scanText }}</div>
    <div class="slate-progress mt-2">
      <div :style="{ width: `${scanPercent}%` }"></div>
    </div>
    <div class="mt-4 space-y-3">
      <div
        v-for="width in SKELETON_ROW_WIDTHS"
        :key="width"
        class="slate-skeleton h-4"
        :style="{ width }"
      ></div>
    </div>
  </div>

  <div v-else-if="courses.length === 0" class="flex flex-col items-center px-8 py-8 text-center">
    <InboxIcon class="size-8 text-ui-subtle" />
    <div class="mt-2 text-[15px] font-semibold">No courses found</div>
    <p class="mt-1 text-ui-muted">
      Moodle Buddy reads the courses that this page shows. Make sure your course overview is
      visible, then reload the page.
    </p>
  </div>

  <template v-else>
    <section v-if="hasUpdates" class="mx-3 mt-3 px-3 py-2.5 rounded-lg bg-ui-accent-soft">
      <div class="font-semibold">{{ updateSummary }}</div>
      <div class="text-[12px] text-ui-muted">{{ updateDetails }}</div>
      <div class="flex items-center gap-3 mt-2">
        <button
          v-if="newResourceCount > 0"
          class="slate-button slate-button-primary h-8 flex-1"
          data-testid="download-button"
          :disabled="isDownloading"
          @click="downloadAllNew"
        >
          <ArrowDownTrayIcon class="size-4" />
          {{ downloadNewLabel }}
        </button>
        <button
          class="text-[12px] font-medium text-ui-accent-text hover:underline"
          @click="markAllAsSeen"
        >
          Mark all as seen
        </button>
      </div>
    </section>
    <section
      v-else
      class="flex items-center gap-2 mx-3 mt-3 px-3 py-2.5 rounded-lg bg-ui-success-soft"
    >
      <CheckCircleIcon class="size-5 text-ui-success" />
      <div>
        <div class="font-semibold">You are up to date</div>
        <div class="text-[12px] text-ui-muted">{{ quietSummary }}</div>
      </div>
    </section>

    <div
      class="mt-3 border-y border-ui-border bg-ui-surface flex-1 min-h-[96px] overflow-y-auto slate-scroll"
    >
      <slate-course-row
        v-for="course in courses"
        :key="course.link"
        :course="course"
        :disabled="isQueueRunning"
        @download-new="downloadNew(course)"
        @download-all="downloadCourse(course)"
        @mark-as-seen="markAsSeen(course)"
        @open="openCoursePage(course.link)"
      />
    </div>

    <div class="p-3 shrink-0">
      <button
        class="slate-button w-full"
        :data-testid="downloadEverythingTestId"
        :disabled="isDownloading"
        @click="downloadAll"
      >
        <ArrowDownTrayIcon class="size-4" />
        {{ downloadEverythingLabel }}
      </button>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed } from "vue"
import { ArrowDownTrayIcon, CheckCircleIcon, InboxIcon } from "@heroicons/vue/20/solid"
import { DESIGN_ID } from "../meta"
import useNavigation from "../../composables/useNavigation"
import { getPercent, pluralize } from "../../core/progress"
import { useDashboard } from "../../core/useDashboard"
import SlateCourseRow from "./SlateCourseRow.vue"

const SKELETON_ROW_WIDTHS = ["70%", "52%", "64%", "45%"]
const LIST_SEPARATOR = " · "
const PRIMARY_TEST_ID = "download-button"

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
} = useDashboard(DESIGN_ID.SLATE)
const { openCoursePage } = useNavigation()

const scanText = computed(() => {
  const { completed, total } = scanProgress.value
  if (total === 0) return "Looking for your courses…"
  return `Scanning course ${Math.min(completed + 1, total)} of ${total}…`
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
const quietSummary = computed(() => `Nothing new in ${pluralize(courses.value.length, "course")}`)

const downloadNewLabel = computed(() => `Download ${pluralize(newResourceCount.value, "new file")}`)
const downloadEverythingLabel = computed(
  () => `Download all files of ${pluralize(courses.value.length, "course")}`
)
const downloadEverythingTestId = computed(() => {
  if (newResourceCount.value > 0) return undefined
  return PRIMARY_TEST_ID
})
</script>

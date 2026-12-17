<template>
  <div v-if="isScanning" class="px-4 pb-2" aria-live="polite">
    <div class="focus-card p-6">
      <div class="focus-eyebrow">{{ scanEyebrow }}</div>
      <div v-if="hasScanTotal" class="flex items-baseline gap-2 mt-2">
        <span class="focus-numeral">{{ scanPosition }}</span>
        <span class="focus-numeral-word text-ui-muted">of {{ scanProgress.total }}</span>
      </div>
      <div v-else class="focus-skeleton h-11 w-1/2 mt-2"></div>
      <div class="focus-progress mt-4">
        <div :style="{ width: `${scanPercent}%` }"></div>
      </div>
      <div class="mt-3 text-ui-muted">Moodle Buddy reads each course once to find what is new.</div>
    </div>
  </div>

  <div v-else-if="courses.length === 0" class="focus-screen px-4 pb-2">
    <div class="focus-card flex flex-col items-center p-6 text-center">
      <div class="flex items-center justify-center size-14 rounded-full bg-ui-raised">
        <InboxIcon class="size-7 text-ui-muted" />
      </div>
      <div class="focus-title mt-4">No courses found</div>
      <p class="mt-1.5 text-ui-muted">
        Moodle Buddy reads the courses that this page shows. Make sure your course overview is
        visible, then reload the page.
      </p>
    </div>
  </div>

  <div v-else class="focus-scroll focus-screen px-4 pb-2 space-y-3">
    <div class="focus-card p-5">
      <template v-if="hasUpdates">
        <div class="flex items-center justify-between">
          <span class="focus-eyebrow">Since your last visit</span>
          <button class="focus-text-button text-[13px]" @click="markAllAsSeen">
            Mark all as seen
          </button>
        </div>
        <div class="flex items-baseline gap-2 mt-2">
          <span class="focus-numeral text-ui-accent-text">{{ updateCount }}</span>
          <span class="focus-numeral-word">{{ updateWords }}</span>
        </div>
        <div class="mt-1.5 text-ui-muted">{{ updateDetails }}</div>
        <button
          v-if="newResourceCount > 0"
          class="focus-button focus-button-primary mt-5"
          data-testid="download-button"
          :disabled="isDownloading"
          @click="downloadAllNew"
        >
          <ArrowDownTrayIcon class="size-5" />
          {{ downloadNewLabel }}
        </button>
      </template>
      <div v-else class="flex items-center gap-4">
        <div
          class="flex items-center justify-center shrink-0 size-14 rounded-full bg-ui-success-soft"
        >
          <CheckIcon class="size-8 text-ui-success" />
        </div>
        <div>
          <div class="focus-title">All caught up</div>
          <div class="mt-0.5 text-ui-muted">{{ quietSummary }}</div>
        </div>
      </div>
    </div>

    <focus-course-card
      v-for="course in featuredCourses"
      :key="course.link"
      :course="course"
      :disabled="isQueueRunning"
      @download-new="downloadNew(course)"
      @download-all="downloadCourse(course)"
      @mark-as-seen="markAsSeen(course)"
      @open="openCoursePage(course.link)"
      @dismiss="dismissResult(course)"
    />

    <div v-if="quietCourses.length > 0" class="focus-card overflow-hidden">
      <button
        class="focus-row-button"
        :aria-expanded="showsQuietCourses"
        @click="toggleQuietCourses"
      >
        <span class="flex-1">{{ quietCoursesLabel }}</span>
        <ChevronDownIcon
          class="size-5 text-ui-subtle transition-transform"
          :class="chevronRotation"
        />
      </button>
      <ul v-if="showsQuietCourses" class="border-t border-ui-border">
        <li
          v-for="course in quietCourses"
          :key="course.link"
          class="flex items-center gap-1 pl-4 pr-2 py-1.5 border-b border-ui-border last:border-b-0"
        >
          <div class="flex-1 min-w-0">
            <div class="text-[14px] font-medium leading-snug break-words">{{ course.name }}</div>
            <div class="text-[13px] text-ui-subtle">{{ getQuietText(course) }}</div>
          </div>
          <button
            v-if="course.resources.length > 0"
            class="focus-icon-button"
            title="Download all files"
            aria-label="Download all files"
            :disabled="isQueueRunning"
            @click="downloadCourse(course)"
          >
            <ArrowDownTrayIcon class="size-5" />
          </button>
          <button
            class="focus-icon-button"
            title="Open course"
            aria-label="Open course"
            @click="openCoursePage(course.link)"
          >
            <ArrowTopRightOnSquareIcon class="size-5" />
          </button>
        </li>
      </ul>
    </div>

    <div class="py-1 text-center">
      <button
        class="focus-text-button"
        :data-testid="downloadEverythingTestId"
        :disabled="isDownloading"
        @click="downloadAll"
      >
        Download all files of all courses
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue"
import {
  ArrowDownTrayIcon,
  ArrowTopRightOnSquareIcon,
  CheckIcon,
  ChevronDownIcon,
  InboxIcon,
} from "@heroicons/vue/20/solid"
import { DESIGN_ID } from "../meta"
import useNavigation from "../../composables/useNavigation"
import { getPercent, pluralize } from "../../core/progress"
import { DashboardCourse, useDashboard } from "../../core/useDashboard"
import FocusCourseCard from "./FocusCourseCard.vue"

const LIST_SEPARATOR = " · "
const PRIMARY_TEST_ID = "download-button"
const EXPANDED_CHEVRON = "rotate-180"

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
  dismissResult,
} = useDashboard(DESIGN_ID.FOCUS)
const { openCoursePage } = useNavigation()

const hasScanTotal = computed(() => scanProgress.value.total > 0)
const scanEyebrow = computed(() => (hasScanTotal.value ? "Scanning course" : "Looking for courses"))
const scanPosition = computed(() =>
  Math.min(scanProgress.value.completed + 1, scanProgress.value.total)
)
const scanPercent = computed(() => {
  if (!hasScanTotal.value) return 0
  return getPercent(scanProgress.value.completed, scanProgress.value.total)
})

const hasUpdates = computed(() => coursesWithUpdates.value.length > 0)
const updateCount = computed(() => newResourceCount.value + newActivityCount.value)
const updateWords = computed(() => {
  const updateNoun = updateCount.value === 1 ? "update" : "updates"
  return `${updateNoun} in ${pluralize(coursesWithUpdates.value.length, "course")}`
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
const downloadEverythingTestId = computed(() => {
  if (newResourceCount.value > 0) return undefined
  return PRIMARY_TEST_ID
})

function isFeatured(course: DashboardCourse): boolean {
  const hasDownloadToShow = course.download !== undefined || course.result !== undefined
  return course.hasUpdates || hasDownloadToShow
}

const featuredCourses = computed(() => courses.value.filter(isFeatured))
const quietCourses = computed(() => courses.value.filter((course) => !isFeatured(course)))

const quietCoursesChoice = ref<boolean>()
const showsQuietCourses = computed(
  () => quietCoursesChoice.value ?? featuredCourses.value.length === 0
)
const chevronRotation = computed(() => (showsQuietCourses.value ? EXPANDED_CHEVRON : ""))
const quietCoursesLabel = computed(() => {
  const courseText = pluralize(quietCourses.value.length, "course")
  if (featuredCourses.value.length === 0) return courseText
  return `${courseText} without updates`
})

function toggleQuietCourses() {
  quietCoursesChoice.value = !showsQuietCourses.value
}

function getQuietText(course: DashboardCourse): string {
  if (course.isFirstScan) return "First scan · updates show up from now on"
  return pluralize(course.resources.length, "file")
}
</script>

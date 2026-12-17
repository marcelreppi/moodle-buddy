<template>
  <div
    class="cmd-row"
    role="option"
    :id="rowId"
    :aria-selected="isCursor"
    :aria-expanded="ariaExpanded"
    :data-cursor="isCursor"
    @click="emit('select')"
  >
    <span class="flex items-center justify-center w-3.5 h-[17px] shrink-0">
      <ChevronRightIcon
        v-if="course.hasUpdates"
        class="size-3.5 text-ui-accent-text"
        :class="chevronRotation"
      />
    </span>

    <div class="flex-1 min-w-0">
      <div class="flex items-start gap-2">
        <span class="flex-1 min-w-0 break-words" :class="nameClasses">{{ course.name }}</span>

        <div v-if="course.download" class="flex items-center gap-2 w-[136px] h-[17px] shrink-0">
          <command-meter :percent="course.download.percent" :segments="METER_SEGMENTS" />
          <span class="cmd-mono text-ui-muted">{{ downloadText }}</span>
        </div>
        <div v-else class="flex h-[17px] items-center shrink-0 cmd-mono" aria-hidden="true">
          <span class="w-9 text-right" :class="newFilesClasses">{{ newFilesText }}</span>
          <span class="w-9 text-right" :class="newActivitiesClasses">{{ newActivitiesText }}</span>
          <span class="w-11 text-right text-ui-subtle">{{ course.resources.length }}</span>
        </div>
      </div>

      <div v-if="course.isFirstScan" class="cmd-mono text-ui-subtle">
        first scan · updates show up from now on
      </div>

      <ul v-if="showsItems" class="mt-1 mb-0.5 space-y-0.5 text-ui-muted">
        <li v-for="item in newItems" :key="item.href" class="flex items-start gap-1.5">
          <component :is="item.icon" class="size-3.5 mt-[1px] shrink-0 text-ui-subtle" />
          <span class="min-w-0 break-words">{{ item.name }}</span>
        </li>
      </ul>

      <div v-if="course.result" class="mt-0.5">
        <div class="flex items-center gap-1.5 cmd-mono" :class="resultColor">
          <span>{{ resultGlyph }}</span>
          <span>{{ resultText }}</span>
        </div>
        <command-report
          v-if="hasProblems"
          class="mt-1 mb-1"
          :failures="course.result.failures"
          :login-required="course.result.loginRequired"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import {
  ChevronRightIcon,
  DocumentIcon,
  FolderIcon,
  PuzzlePieceIcon,
} from "@heroicons/vue/16/solid"
import { Resource } from "@types"
import { isActivity, isFolder } from "@shared/resourceHelpers"
import { DashboardCourse } from "../../core/useDashboard"
import CommandMeter from "./CommandMeter.vue"
import CommandReport from "./CommandReport.vue"
import { CURSOR_ROW_ID } from "./ids"

const METER_SEGMENTS = 12
const NO_COUNT = "·"
const EXPANDED_CHEVRON = "rotate-90"
const SUCCESS_GLYPH = "✓"
const WARNING_GLYPH = "!"
const HIGHLIGHTED_COUNT = "text-ui-accent-text font-semibold"
const QUIET_COUNT = "text-ui-subtle"

const props = defineProps<{ course: DashboardCourse; isCursor: boolean; isExpanded: boolean }>()

const emit = defineEmits<{
  (e: "select"): void
}>()

const rowId = computed(() => (props.isCursor ? CURSOR_ROW_ID : undefined))
const ariaExpanded = computed(() => (props.course.hasUpdates ? props.isExpanded : undefined))
const chevronRotation = computed(() => (props.isExpanded ? EXPANDED_CHEVRON : ""))
const nameClasses = computed(() => (props.course.hasUpdates ? "font-medium" : "text-ui-muted"))

function getCountText(count: number): string {
  return count === 0 ? NO_COUNT : String(count)
}

function getCountClasses(count: number): string {
  return count === 0 ? QUIET_COUNT : HIGHLIGHTED_COUNT
}

const newFilesText = computed(() => getCountText(props.course.newResources.length))
const newFilesClasses = computed(() => getCountClasses(props.course.newResources.length))
const newActivitiesText = computed(() => getCountText(props.course.newActivities.length))
const newActivitiesClasses = computed(() => getCountClasses(props.course.newActivities.length))

function getItemIcon(resource: Resource) {
  if (isActivity(resource)) return PuzzlePieceIcon
  if (isFolder(resource)) return FolderIcon
  return DocumentIcon
}

const showsItems = computed(
  () => props.isExpanded && props.course.hasUpdates && props.course.download === undefined
)
const newItems = computed(() =>
  [...props.course.newResources, ...props.course.newActivities].map((resource) => ({
    href: resource.href,
    name: resource.name,
    icon: getItemIcon(resource),
  }))
)

const downloadText = computed(() => {
  const download = props.course.download
  if (download === undefined || download.isPending) return "queued"
  return `${download.completed}/${download.attempted}`
})

const hasProblems = computed(() => {
  const result = props.course.result
  return result !== undefined && (result.failed > 0 || result.loginRequired)
})
const resultGlyph = computed(() => (hasProblems.value ? WARNING_GLYPH : SUCCESS_GLYPH))
const resultColor = computed(() => (hasProblems.value ? "text-ui-warning" : "text-ui-success"))
const resultText = computed(() => {
  const result = props.course.result
  if (result === undefined) return ""
  const downloadedText = `${result.completed} downloaded`
  if (result.failed === 0) return downloadedText
  return `${downloadedText} · ${result.failed} failed`
})
</script>

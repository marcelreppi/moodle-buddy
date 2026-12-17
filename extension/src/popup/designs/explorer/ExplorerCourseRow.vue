<template>
  <div
    class="ex-row"
    role="treeitem"
    tabindex="0"
    :aria-expanded="ariaExpanded"
    @click="emit('expand', !isExpanded)"
    @keydown.space.prevent="emit('tick')"
    @keydown.right.prevent="emit('expand', true)"
    @keydown.left.prevent="emit('expand', false)"
  >
    <ChevronRightIcon class="ex-chevron" :class="chevronClass" />
    <explorer-tick
      :state="tickState"
      :disabled="isTickDisabled"
      :label="course.name"
      @toggle="emit('tick')"
    />
    <component :is="folderIcon" class="size-4 shrink-0" :class="folderClass" />
    <span class="ex-name" :class="nameClass">{{ course.name }}</span>
    <span v-if="course.hasUpdates" class="ex-badge" :title="updatesText">
      {{ course.updateCount }}
    </span>
    <span v-else class="ex-count">{{ fileCountText }}</span>
    <span v-if="!isDownloadingCourse" class="ex-row-actions">
      <button
        v-if="canDownload"
        class="ex-tool"
        :title="downloadTitle"
        :disabled="disabled"
        @click.stop="emit('download')"
      >
        <ArrowDownTrayIcon class="size-3.5" />
      </button>
      <button
        v-if="course.hasUpdates"
        class="ex-tool"
        title="Mark as seen"
        @click.stop="emit('mark-as-seen')"
      >
        <CheckIcon class="size-3.5" />
      </button>
      <button class="ex-tool" title="Open course" @click.stop="emit('open')">
        <ArrowTopRightOnSquareIcon class="size-3.5" />
      </button>
    </span>
  </div>

  <div v-if="showsDetails" class="ex-children ml-[11px] pb-1" role="group">
    <div v-if="isDownloadingCourse" class="px-1.5 py-1" aria-live="polite">
      <div class="ex-progress">
        <div :style="{ width: `${downloadPercent}%` }"></div>
      </div>
      <div class="mt-1 text-[11.5px] text-ui-muted">{{ downloadText }}</div>
    </div>

    <div v-if="hasResult" class="px-1.5 py-1">
      <div class="flex items-center gap-1.5 font-semibold" :class="resultClass">
        <component :is="resultIcon" class="size-4 shrink-0" />
        <span class="flex-1">{{ resultText }}</span>
        <button class="ex-tool -my-1" title="Hide this result" @click="emit('dismiss')">
          <XMarkIcon class="size-3.5" />
        </button>
      </div>
      <div v-if="hasProblems" class="mt-1.5">
        <explorer-problems v-if="course.result" :result="course.result" />
      </div>
    </div>

    <template v-if="showsNewItems">
      <div v-for="item in newItems" :key="item.href" class="ex-row" role="treeitem" tabindex="0">
        <component :is="item.icon" class="size-4 shrink-0 text-ui-subtle" />
        <span class="ex-name">{{ item.name }}</span>
        <span v-if="item.marker" class="ex-marker ex-marker-plain">{{ item.marker }}</span>
      </div>
    </template>
    <div v-if="showsQuietText" class="px-1.5 py-1 text-[11.5px] text-ui-subtle">
      {{ quietText }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import {
  ArrowDownTrayIcon,
  ArrowTopRightOnSquareIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronRightIcon,
  DocumentIcon,
  ExclamationTriangleIcon,
  FolderIcon,
  FolderOpenIcon,
  PuzzlePieceIcon,
  XMarkIcon,
} from "@heroicons/vue/16/solid"
import { Resource } from "@types"
import { isActivity, isFolder } from "@shared/resourceHelpers"
import { pluralize } from "../../core/progress"
import { SELECTION_STATE } from "../../core/selection"
import { DashboardCourse } from "../../core/useDashboard"
import ExplorerProblems from "./ExplorerProblems.vue"
import ExplorerTick from "./ExplorerTick.vue"

const LIST_SEPARATOR = " · "
const OPEN_CHEVRON_CLASS = "ex-chevron-open"
const ACTIVITY_MARKER = "ACTIVITY"

const props = defineProps<{
  course: DashboardCourse
  isTicked: boolean
  canTick: boolean
  isExpanded: boolean
  onlyNew: boolean
  disabled: boolean
}>()

const emit = defineEmits<{
  (e: "tick"): void
  (e: "expand", isExpanded: boolean): void
  (e: "download"): void
  (e: "mark-as-seen"): void
  (e: "open"): void
  (e: "dismiss"): void
}>()

const isDownloadingCourse = computed(() => props.course.download !== undefined)
const hasResult = computed(() => props.course.result !== undefined)
const showsDetails = computed(
  () => props.isExpanded || isDownloadingCourse.value || hasResult.value
)
const ariaExpanded = computed(() => showsDetails.value)
const chevronClass = computed(() => (showsDetails.value ? OPEN_CHEVRON_CLASS : ""))

const isTickDisabled = computed(() => props.disabled || !props.canTick)
const tickState = computed(() => {
  const isEffectivelyTicked = props.isTicked && props.canTick
  return isEffectivelyTicked ? SELECTION_STATE.ALL : SELECTION_STATE.NONE
})

const folderIcon = computed(() => (showsDetails.value ? FolderOpenIcon : FolderIcon))
const folderClass = computed(() => (props.course.hasUpdates ? "text-ui-muted" : "text-ui-subtle"))
const nameClass = computed(() => (props.course.hasUpdates ? "font-semibold" : "text-ui-muted"))

const fileCountText = computed(() => pluralize(props.course.resources.length, "file"))
const updatesText = computed(() => {
  const parts: string[] = []
  if (props.course.newResources.length > 0) {
    parts.push(pluralize(props.course.newResources.length, "new file"))
  }
  if (props.course.newActivities.length > 0) {
    parts.push(pluralize(props.course.newActivities.length, "new activity", "new activities"))
  }
  return parts.join(LIST_SEPARATOR)
})

const downloadsOnlyNew = computed(() => props.onlyNew && props.course.newResources.length > 0)
const canDownload = computed(() => props.course.resources.length > 0)
const downloadTitle = computed(() => {
  if (downloadsOnlyNew.value) {
    return `Download ${pluralize(props.course.newResources.length, "new file")}`
  }
  return `Download all ${pluralize(props.course.resources.length, "file")}`
})

function getItemIcon(resource: Resource) {
  if (isActivity(resource)) return PuzzlePieceIcon
  if (isFolder(resource)) return FolderIcon
  return DocumentIcon
}

const newItems = computed(() =>
  [...props.course.newResources, ...props.course.newActivities].map((resource) => ({
    href: resource.href,
    name: resource.name,
    icon: getItemIcon(resource),
    marker: isActivity(resource) ? ACTIVITY_MARKER : "",
  }))
)
const showsNewItems = computed(() => props.isExpanded && !isDownloadingCourse.value)
const showsQuietText = computed(
  () => showsNewItems.value && newItems.value.length === 0 && !hasResult.value
)
const quietText = computed(() => {
  if (props.course.isFirstScan) return "Scanned for the first time. Updates show up from now on."
  return "Nothing new in this course."
})

const downloadPercent = computed(() => props.course.download?.percent ?? 0)
const downloadText = computed(() => {
  const download = props.course.download
  if (download === undefined || download.isPending) return "Waiting for its turn…"
  return `Saving ${download.completed} of ${download.attempted}`
})

const hasProblems = computed(() => {
  const result = props.course.result
  return result !== undefined && (result.failed > 0 || result.loginRequired)
})
const resultIcon = computed(() => (hasProblems.value ? ExclamationTriangleIcon : CheckCircleIcon))
const resultClass = computed(() => (hasProblems.value ? "text-ui-warning" : "text-ui-success"))
const resultText = computed(() => {
  const result = props.course.result
  if (result === undefined) return ""
  const savedText = `${pluralize(result.completed, "file")} saved`
  if (result.failed === 0) return savedText
  return `${savedText}${LIST_SEPARATOR}${result.failed} missing`
})
</script>

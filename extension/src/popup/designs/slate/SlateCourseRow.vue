<template>
  <div class="px-3 py-2 border-b border-ui-border last:border-b-0">
    <div class="flex items-start gap-2">
      <span
        class="mt-[7px] size-1.5 rounded-full shrink-0"
        :class="course.hasUpdates ? 'bg-ui-accent' : 'bg-transparent'"
      ></span>
      <div class="flex-1 min-w-0">
        <div class="font-medium break-words" :class="{ 'text-ui-muted': !course.hasUpdates }">
          {{ course.name }}
        </div>

        <div v-if="course.download" class="mt-1.5 mb-0.5">
          <div class="slate-progress">
            <div :style="{ width: `${course.download.percent}%` }"></div>
          </div>
          <div class="mt-1 text-[12px] text-ui-muted">{{ downloadText }}</div>
        </div>

        <button
          v-else-if="course.hasUpdates"
          class="flex items-center gap-1 text-[12px] text-ui-accent-text hover:underline"
          :aria-expanded="showsDetails"
          @click="toggleDetails"
        >
          <ChevronRightIcon class="size-3.5 transition-transform" :class="chevronRotation" />
          {{ updatesText }}
        </button>
        <div v-else class="text-[12px] text-ui-subtle">{{ quietText }}</div>

        <ul v-if="showsDetails && !course.download" class="mt-1 space-y-0.5 text-[12px]">
          <li v-for="item in newItems" :key="item.href" class="flex items-start gap-1.5">
            <component :is="item.icon" class="size-3.5 mt-[2px] shrink-0 text-ui-subtle" />
            <span class="break-words min-w-0">{{ item.name }}</span>
          </li>
        </ul>

        <div v-if="course.result" class="mt-1.5 text-[12px]">
          <div class="flex items-center gap-1.5" :class="resultColor">
            <component :is="resultIcon" class="size-4 shrink-0" />
            <span class="flex-1 font-medium">{{ resultText }}</span>
          </div>
          <div
            v-if="course.result.loginRequired"
            role="alert"
            class="mt-1 p-2 rounded-md bg-ui-danger-soft"
          >
            <div class="font-semibold text-ui-danger">{{ LOGIN_REQUIRED_TITLE }}</div>
            <div class="text-ui-muted">{{ LOGIN_REQUIRED_ADVICE }}</div>
          </div>
          <details v-if="failureGroups.length > 0" class="mt-1 rounded-md bg-ui-warning-soft">
            <summary class="px-2 py-1 font-medium cursor-pointer">Files that are missing</summary>
            <div class="px-2 pb-1.5">
              <div v-for="group in failureGroups" :key="group.reason">
                <div class="text-ui-muted">{{ group.explanation }}</div>
                <ul class="pl-4 list-disc">
                  <li v-for="(name, index) in group.names" :key="index" class="break-words">
                    {{ name }}
                  </li>
                </ul>
              </div>
            </div>
          </details>
        </div>
      </div>

      <div v-if="!course.download" class="flex items-center shrink-0 -mr-1.5">
        <button
          v-if="hasNewResources"
          class="slate-button h-[26px] px-2 mr-1 text-[12px]"
          :disabled="disabled"
          @click="emit('download-new')"
        >
          <ArrowDownTrayIcon class="size-3.5" />
          {{ course.newResources.length }} new
        </button>
        <button
          v-if="course.hasUpdates"
          class="slate-icon-button"
          title="Mark as seen"
          @click="emit('mark-as-seen')"
        >
          <CheckIcon class="size-4" />
        </button>
        <button
          v-if="hasResources"
          class="slate-icon-button"
          :title="downloadAllTitle"
          :disabled="disabled"
          @click="emit('download-all')"
        >
          <ArrowDownTrayIcon class="size-4" />
        </button>
        <button class="slate-icon-button" title="Open course" @click="emit('open')">
          <ArrowTopRightOnSquareIcon class="size-4" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue"
import {
  ArrowDownTrayIcon,
  ArrowTopRightOnSquareIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronRightIcon,
  DocumentIcon,
  ExclamationTriangleIcon,
  FolderIcon,
  PuzzlePieceIcon,
} from "@heroicons/vue/20/solid"
import { Resource } from "@types"
import { sendEvent } from "@shared/helpers"
import { isActivity, isFolder } from "@shared/resourceHelpers"
import { groupFailures, LOGIN_REQUIRED_ADVICE, LOGIN_REQUIRED_TITLE } from "../../core/failures"
import { pluralize } from "../../core/progress"
import { DashboardCourse } from "../../core/useDashboard"
import { options } from "../../state"

const LIST_SEPARATOR = " · "
const EXPANDED_CHEVRON = "rotate-90"

const props = defineProps<{ course: DashboardCourse; disabled: boolean }>()

const emit = defineEmits<{
  (e: "download-new"): void
  (e: "download-all"): void
  (e: "mark-as-seen"): void
  (e: "open"): void
}>()

const showsDetails = ref(options.value?.alwaysShowDetails ?? false)
const chevronRotation = computed(() => (showsDetails.value ? EXPANDED_CHEVRON : ""))

function toggleDetails() {
  showsDetails.value = !showsDetails.value
  if (showsDetails.value) {
    sendEvent("show-details-dashboard-page", true)
  }
}

const hasResources = computed(() => props.course.resources.length > 0)
const hasNewResources = computed(() => props.course.newResources.length > 0)
const downloadAllTitle = computed(
  () => `Download all ${pluralize(props.course.resources.length, "file")}`
)

const updatesText = computed(() => {
  const parts: string[] = []
  if (hasNewResources.value) {
    parts.push(pluralize(props.course.newResources.length, "new file"))
  }
  if (props.course.newActivities.length > 0) {
    parts.push(pluralize(props.course.newActivities.length, "new activity", "new activities"))
  }
  return parts.join(LIST_SEPARATOR)
})
const quietText = computed(() => {
  if (props.course.isFirstScan) return "Scanned for the first time · updates show up from now on"
  return `No updates · ${pluralize(props.course.resources.length, "file")}`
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
  }))
)

const downloadText = computed(() => {
  const download = props.course.download
  if (download === undefined || download.isPending) return "Waiting…"
  return `Downloading ${download.completed} of ${download.attempted}`
})

const hasProblems = computed(() => {
  const result = props.course.result
  return result !== undefined && (result.failed > 0 || result.loginRequired)
})
const resultIcon = computed(() => (hasProblems.value ? ExclamationTriangleIcon : CheckCircleIcon))
const resultColor = computed(() => (hasProblems.value ? "text-ui-warning" : "text-ui-success"))
const resultText = computed(() => {
  const result = props.course.result
  if (result === undefined) return ""
  const downloadedText = `${pluralize(result.completed, "file")} downloaded`
  if (result.failed === 0) return downloadedText
  return `${downloadedText}${LIST_SEPARATOR}${result.failed} failed`
})
const failureGroups = computed(() => groupFailures(props.course.result?.failures ?? []))
</script>

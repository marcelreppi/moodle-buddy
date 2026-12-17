<template>
  <div v-if="isRunning" aria-live="polite">
    <div class="flex items-center justify-between">
      <span class="font-semibold">{{ runningText }}</span>
      <button v-if="cancelable" class="text-[12px] slate-link" @click="emit('cancel')">
        Cancel
      </button>
    </div>
    <div class="slate-progress mt-2">
      <div :style="{ width: `${progress.percent}%` }"></div>
    </div>
    <div v-if="progress.failed > 0" class="mt-1.5 text-[12px] text-ui-warning">
      {{ failedText }}
    </div>
  </div>

  <div v-else>
    <div class="flex items-start gap-2">
      <component :is="resultIcon" class="size-5 shrink-0" :class="resultIconColor" />
      <div class="flex-1 min-w-0">
        <div class="font-semibold">{{ resultTitle }}</div>
        <div v-if="result.failed > 0" class="text-[12px] text-ui-muted">{{ failedText }}</div>
      </div>
    </div>

    <div
      v-if="result.loginRequired"
      role="alert"
      class="mt-2 p-2.5 rounded-md bg-ui-danger-soft text-[12px]"
    >
      <div class="font-semibold text-ui-danger">{{ LOGIN_REQUIRED_TITLE }}</div>
      <div class="text-ui-muted">{{ LOGIN_REQUIRED_ADVICE }}</div>
    </div>

    <details
      v-if="failureGroups.length > 0"
      class="mt-2 rounded-md bg-ui-warning-soft text-[12px]"
      open
    >
      <summary class="px-2.5 py-1.5 font-semibold cursor-pointer">Files that are missing</summary>
      <div class="px-2.5 pb-2 max-h-28 overflow-y-auto slate-scroll">
        <div v-for="group in failureGroups" :key="group.reason" class="mt-1 first:mt-0">
          <div class="text-ui-muted">{{ group.explanation }}</div>
          <ul class="pl-4 list-disc">
            <li v-for="(name, index) in group.names" :key="index" class="break-words">
              {{ name }}
            </li>
          </ul>
        </div>
      </div>
    </details>

    <div class="flex gap-2 mt-2.5">
      <button v-if="result.completed > 0" class="slate-button flex-1" @click="openDownloadsFolder">
        <FolderOpenIcon class="size-4" />
        Show in folder
      </button>
      <button class="slate-button flex-1" @click="emit('dismiss')">Done</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  FolderOpenIcon,
  XCircleIcon,
} from "@heroicons/vue/20/solid"
import useNavigation from "../../composables/useNavigation"
import { groupFailures, LOGIN_REQUIRED_ADVICE, LOGIN_REQUIRED_TITLE } from "../../core/failures"
import { DownloadProgress, DownloadResult, pluralize } from "../../core/progress"

const props = withDefaults(
  defineProps<{
    isRunning: boolean
    progress: DownloadProgress
    result: DownloadResult
    cancelable?: boolean
  }>(),
  { cancelable: true }
)

const emit = defineEmits<{
  (e: "cancel"): void
  (e: "dismiss"): void
}>()

const { openDownloadsFolder } = useNavigation()

const runningText = computed(() => {
  if (props.progress.isPending) return "Starting download…"
  return `Downloading ${props.progress.completed} of ${props.progress.attempted}`
})
const failedCount = computed(() => (props.isRunning ? props.progress.failed : props.result.failed))
const failedText = computed(() => `${pluralize(failedCount.value, "file")} could not be downloaded`)
const failureGroups = computed(() => groupFailures(props.result.failures))

const hasProblems = computed(() => props.result.failed > 0 || props.result.loginRequired)
const resultTitle = computed(() => {
  const downloadedText = `${pluralize(props.result.completed, "file")} downloaded`
  if (props.result.wasCancelled) return `Cancelled · ${downloadedText}`
  return downloadedText
})
const resultIcon = computed(() => {
  if (props.result.wasCancelled) return XCircleIcon
  if (hasProblems.value) return ExclamationTriangleIcon
  return CheckCircleIcon
})
const resultIconColor = computed(() => {
  if (props.result.wasCancelled) return "text-ui-subtle"
  if (hasProblems.value) return "text-ui-warning"
  return "text-ui-success"
})
</script>

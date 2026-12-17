<template>
  <div class="focus-scroll focus-screen px-4 pb-2">
    <div v-if="isRunning" class="focus-card p-6" aria-live="polite">
      <div class="focus-eyebrow">{{ runningEyebrow }}</div>
      <div class="flex items-baseline gap-2 mt-2">
        <span class="focus-numeral">{{ progress.completed }}</span>
        <span class="focus-numeral-word text-ui-muted">of {{ progress.attempted }}</span>
      </div>
      <div class="focus-progress mt-4">
        <div :style="{ width: `${progress.percent}%` }"></div>
      </div>
      <div v-if="progress.failed > 0" class="mt-2 text-[14px] text-ui-warning">
        {{ failedText }}
      </div>
      <p v-if="showsVideoHint" class="mt-3 text-[14px] text-ui-muted">
        Keep the page open and do not click anything on it until every video has started. Many
        videos at once can be slow.
      </p>
      <button class="focus-button mt-5" @click="emit('cancel')">Cancel</button>
    </div>

    <div v-else class="focus-card flex flex-col items-center p-6 text-center">
      <div class="flex items-center justify-center size-14 rounded-full" :class="resultTone.circle">
        <component :is="resultIcon" class="size-8" :class="resultTone.icon" />
      </div>
      <div class="focus-title mt-4">{{ resultTitle }}</div>
      <div v-if="resultDetail" class="mt-1 text-ui-muted">{{ resultDetail }}</div>

      <focus-failures
        v-if="hasProblems"
        class="w-full mt-4"
        :failures="result.failures"
        :login-required="result.loginRequired"
      />

      <button
        v-if="hasDownloadedFiles"
        class="focus-button focus-button-primary mt-5"
        @click="openDownloadsFolder"
      >
        <FolderOpenIcon class="size-5" />
        Show in folder
      </button>
      <button class="focus-button mt-2.5" :class="doneButtonClass" @click="emit('dismiss')">
        Done
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import {
  CheckIcon,
  ExclamationTriangleIcon,
  FolderOpenIcon,
  XMarkIcon,
} from "@heroicons/vue/20/solid"
import useNavigation from "../../composables/useNavigation"
import { DownloadProgress, DownloadResult, pluralize } from "../../core/progress"
import FocusFailures from "./FocusFailures.vue"

interface Tone {
  circle: string
  icon: string
}

const SUCCESS_TONE: Tone = { circle: "bg-ui-success-soft", icon: "text-ui-success" }
const WARNING_TONE: Tone = { circle: "bg-ui-warning-soft", icon: "text-ui-warning" }
const NEUTRAL_TONE: Tone = { circle: "bg-ui-raised", icon: "text-ui-muted" }
const PRIMARY_BUTTON_CLASS = "focus-button-primary"

const props = defineProps<{
  isRunning: boolean
  progress: DownloadProgress
  result: DownloadResult
  showsVideoHint: boolean
}>()

const emit = defineEmits<{
  (e: "cancel"): void
  (e: "dismiss"): void
}>()

const { openDownloadsFolder } = useNavigation()

const runningEyebrow = computed(() => (props.progress.isPending ? "Starting" : "Downloading"))
const failedCount = computed(() => (props.isRunning ? props.progress.failed : props.result.failed))
const failedText = computed(() => `${pluralize(failedCount.value, "file")} could not be downloaded`)

const hasProblems = computed(() => props.result.failed > 0 || props.result.loginRequired)
const hasDownloadedFiles = computed(() => props.result.completed > 0)
const downloadedText = computed(() => `${pluralize(props.result.completed, "file")} downloaded`)

const resultTitle = computed(() => {
  if (props.result.wasCancelled) return "Download cancelled"
  return downloadedText.value
})
const resultDetail = computed(() => {
  if (props.result.wasCancelled) return downloadedText.value
  if (props.result.failed > 0) return failedText.value
  return ""
})
const resultIcon = computed(() => {
  if (props.result.wasCancelled) return XMarkIcon
  if (hasProblems.value) return ExclamationTriangleIcon
  return CheckIcon
})
const resultTone = computed(() => {
  if (props.result.wasCancelled) return NEUTRAL_TONE
  if (hasProblems.value) return WARNING_TONE
  return SUCCESS_TONE
})
const doneButtonClass = computed(() => (hasDownloadedFiles.value ? "" : PRIMARY_BUTTON_CLASS))
</script>

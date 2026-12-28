<template>
  <div class="flex flex-col items-center w-full mt-5">
    <div class="flex justify-between w-full text-sm">
      <div class="text-left">{{ progressText }}</div>
      <div v-if="cancelable && !done" class="flex-row-reverse">
        <button class="btn btn-xs btn-ghost" @click="onCancel">Cancel</button>
      </div>
    </div>
    <progress
      class="progress progress-success w-full h-4 mt-1"
      :value="progress"
      :max="MAX_PROGRESS"
    ></progress>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue"

type Actions = "scan" | "download"
const actionText: Record<Actions, string> = {
  scan: "Scanning",
  download: "Downloading",
}
const MAX_PROGRESS = 100
const DEFAULT_PROGRESS = 5
const UNKNOWN_TOTAL = -1
const DONE_TEXT = "Done!"
const PENDING_TEXT = "Pending..."

const props = withDefaults(
  defineProps<{
    action: Actions
    cancelable?: boolean
    isPending?: boolean
    onDone?: () => void
    onCancel?: () => void
  }>(),
  {
    cancelable: true,
    isPending: false,
    onDone: () => {},
    onCancel: () => {},
  }
)

const total = ref(UNKNOWN_TOTAL)
const completed = ref(0)
const errors = ref(0)
const progress = ref(DEFAULT_PROGRESS)
const done = ref(false)

const isTotalKnown = computed(() => total.value !== UNKNOWN_TOTAL)
const isFinished = computed(() => progress.value === MAX_PROGRESS)
const hasErrors = computed(() => errors.value > 0)

const scanCountText = computed(() => {
  return `${actionText.scan}... ${completed.value}/${total.value}`
})

const downloadCountText = computed(() => {
  // A failed file is taken out of the total, so both together are all the files
  const attempted = total.value + errors.value
  const downloadedText = `${completed.value} of ${attempted} downloaded`
  if (!hasErrors.value) {
    return downloadedText
  }
  return `${downloadedText} · ${errors.value} failed`
})

const countTextByAction: Record<Actions, () => string> = {
  scan: () => scanCountText.value,
  download: () => downloadCountText.value,
}

const countText = computed(() => {
  if (!isTotalKnown.value) {
    return `${actionText[props.action]}...`
  }
  return countTextByAction[props.action]()
})

const progressText = computed(() => {
  if (isFinished.value && hasErrors.value) {
    return `${DONE_TEXT} ${countText.value}`
  }
  if (isFinished.value) {
    return DONE_TEXT
  }
  if (props.isPending) {
    return PENDING_TEXT
  }
  return countText.value
})

const setProgress = (newTotal: number, newCompleted = 0, newErrors = 0) => {
  total.value = newTotal
  completed.value = newCompleted
  errors.value = newErrors

  if (total.value === 0) {
    // Handle edge case (eg. empty folders)
    progress.value = MAX_PROGRESS
  } else {
    // Rounded down, so that the bar is not done before the last of many files
    const completedPercentage = Math.floor((completed.value / total.value) * MAX_PROGRESS)
    progress.value = Math.max(completedPercentage, DEFAULT_PROGRESS)
  }

  if (progress.value === MAX_PROGRESS) {
    done.value = true

    if (props.onDone) props.onDone()
  }
}

const resetProgress = () => {
  total.value = UNKNOWN_TOTAL
  completed.value = 0
  errors.value = 0
  progress.value = DEFAULT_PROGRESS
  done.value = false
}

defineExpose({
  setProgress,
  resetProgress,
})

resetProgress()
</script>

<style></style>

<template>
  <section
    v-if="isVisible"
    class="mt-3 text-sm text-left rounded-md border text-gray-800"
    :class="containerColors"
  >
    <div v-if="loginRequired" role="alert" class="px-3 pt-2">
      <p class="font-semibold text-mb-red">Moodle asked you to log in again</p>
      <p class="mt-1 mb-2">Log in to Moodle, reload the page and start the download again.</p>
    </div>
    <details v-if="hasFailures">
      <summary class="cursor-pointer px-3 py-2 font-semibold" :class="summaryBorder">
        <ExclamationTriangleIcon
          v-if="!loginRequired"
          aria-hidden="true"
          class="inline-block size-4 mr-1 text-amber-700"
        />
        <span aria-live="polite">{{ summaryText }}</span>
      </summary>
      <div class="max-h-40 overflow-y-auto scrollbar px-3 pb-2">
        <div v-for="group in failureGroups" :key="group.reason" class="py-1">
          <p v-if="group.showsExplanation" class="font-medium">{{ group.explanation }}</p>
          <ul class="pl-4 list-disc text-xs">
            <li v-for="(name, index) in group.names" :key="index" class="break-all">
              {{ name }}
            </li>
          </ul>
        </div>
      </div>
    </details>
  </section>
</template>

<script setup lang="ts">
import { ExclamationTriangleIcon } from "@heroicons/vue/24/outline"
import { computed } from "vue"
import {
  DOWNLOAD_FAILURE,
  DOWNLOAD_FAILURE_EXPLANATION,
  type DownloadFailure,
  type DownloadFailureReason,
} from "@shared/downloadFailure"

interface FailureGroup {
  reason: DownloadFailureReason
  explanation: string
  showsExplanation: boolean
  names: string[]
}

const UNNAMED_RESOURCE_LABEL = "Unnamed resource"
const LOGIN_REQUIRED_COLORS = "border-mb-red bg-red-50"
const FAILURE_COLORS = "border-amber-300 bg-amber-50"
const BORDER_BELOW_LOGIN_HINT = "border-t border-red-200"

const props = defineProps<{ failures: DownloadFailure[]; loginRequired: boolean }>()

const hasFailures = computed(() => props.failures.length > 0)
const isVisible = computed(() => props.loginRequired || hasFailures.value)

const containerColors = computed(() => {
  if (props.loginRequired) {
    return LOGIN_REQUIRED_COLORS
  }
  return FAILURE_COLORS
})

const summaryBorder = computed(() => {
  if (props.loginRequired) {
    return BORDER_BELOW_LOGIN_HINT
  }
  return ""
})

const summaryText = computed(() => {
  const failureCount = props.failures.length
  const fileNoun = failureCount === 1 ? "file" : "files"
  return `${failureCount} ${fileNoun} couldn't be downloaded`
})

const namesByReason = computed(() => {
  const result = new Map<DownloadFailureReason, string[]>()
  for (const { reason, name } of props.failures) {
    const namesOfReason = result.get(reason) ?? []
    namesOfReason.push(name || UNNAMED_RESOURCE_LABEL)
    result.set(reason, namesOfReason)
  }
  return result
})

const failureGroups = computed<FailureGroup[]>(() => {
  const hasSeveralReasons = namesByReason.value.size > 1

  return [...namesByReason.value].map(([reason, names]) => {
    const isExplainedByLoginHint = reason === DOWNLOAD_FAILURE.LOGIN_REQUIRED
    return {
      reason,
      explanation: DOWNLOAD_FAILURE_EXPLANATION[reason],
      showsExplanation: hasSeveralReasons || !isExplainedByLoginHint,
      names,
    }
  })
})
</script>

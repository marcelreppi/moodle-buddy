<template>
  <section
    v-if="loginRequired || failures.length"
    class="mt-3 text-sm text-left rounded-md border text-gray-800"
    :class="loginRequired ? 'border-mb-red bg-red-50' : 'border-amber-300 bg-amber-50'"
  >
    <div v-if="loginRequired" role="alert" class="px-3 pt-2">
      <p class="font-semibold text-mb-red">Moodle asked you to log in again</p>
      <p class="mt-1 mb-2">Log in to Moodle, reload the page and start the download again.</p>
    </div>
    <details v-if="failures.length">
      <summary
        class="cursor-pointer px-3 py-2 font-semibold"
        :class="{ 'border-t border-red-200': loginRequired }"
      >
        <ExclamationTriangleIcon
          v-if="!loginRequired"
          aria-hidden="true"
          class="inline-block size-4 mr-1 text-amber-700"
        />
        <span aria-live="polite">
          {{ failures.length }} {{ failures.length === 1 ? "file" : "files" }} couldn't be
          downloaded
        </span>
      </summary>
      <div class="max-h-40 overflow-y-auto scrollbar px-3 pb-2">
        <div v-for="[reason, names] in groups" :key="reason" class="py-1">
          <p
            v-if="reason !== DOWNLOAD_FAILURE.LOGIN_REQUIRED || groups.size > 1"
            class="font-medium"
          >
            {{ explanations[reason] }}
          </p>
          <ul class="pl-4 list-disc text-xs">
            <li v-for="(name, index) in names" :key="index" class="break-all">
              {{ name || "Unnamed resource" }}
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
  type DownloadFailure,
  type DownloadFailureReason,
} from "@shared/downloadFailure"

const props = defineProps<{ failures: DownloadFailure[]; loginRequired: boolean }>()

const explanations: Record<DownloadFailureReason, string> = {
  LOGIN_REQUIRED: "Login required.",
  NOT_FOUND: "The file could not be found.",
  ACCESS_DENIED: "The server denied access.",
  WEB_PAGE: "The link returned a web page instead of a file.",
  NETWORK: "The connection failed. Check your network and try again.",
  SERVER: "The server could not deliver the file.",
  NO_SPACE: "Free up some disk space and try again.",
  SAVE_FAILED: "The browser could not save the file.",
  CANCELLED: "The download was cancelled in the browser.",
  UNKNOWN: "The download failed. Try opening the file in Moodle.",
}

const groups = computed(() => {
  const result = new Map<DownloadFailureReason, string[]>()
  for (const { reason, name } of props.failures) {
    const names = result.get(reason)
    if (names) names.push(name)
    else result.set(reason, [name])
  }
  return result
})
</script>

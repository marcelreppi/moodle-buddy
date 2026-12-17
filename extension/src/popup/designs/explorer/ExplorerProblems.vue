<template>
  <div
    v-if="result.loginRequired"
    role="alert"
    class="mb-2 px-2.5 py-2 rounded-md border border-ui-danger/30 bg-ui-danger-soft"
  >
    <div class="font-semibold text-ui-danger">{{ LOGIN_REQUIRED_TITLE }}</div>
    <div class="text-ui-muted">{{ LOGIN_REQUIRED_ADVICE }}</div>
  </div>

  <details v-if="failureGroups.length > 0" class="mb-2 rounded-md bg-ui-warning-soft" open>
    <summary class="px-2.5 py-1.5 font-semibold cursor-pointer">{{ summaryText }}</summary>
    <div class="px-2.5 pb-2 max-h-24 overflow-y-auto ex-scroll">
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
</template>

<script setup lang="ts">
import { computed } from "vue"
import { groupFailures, LOGIN_REQUIRED_ADVICE, LOGIN_REQUIRED_TITLE } from "../../core/failures"
import { DownloadResult, pluralize } from "../../core/progress"

const props = defineProps<{ result: DownloadResult }>()

const failureGroups = computed(() => groupFailures(props.result.failures))
const summaryText = computed(
  () => `${pluralize(props.result.failures.length, "file")} did not arrive`
)
</script>

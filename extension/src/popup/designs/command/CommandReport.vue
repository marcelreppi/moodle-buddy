<template>
  <div class="space-y-2">
    <div
      v-if="loginRequired"
      role="alert"
      class="px-2.5 py-2 rounded-md border-l-2 border-ui-danger bg-ui-danger-soft"
    >
      <div class="font-semibold text-ui-danger">{{ LOGIN_REQUIRED_TITLE }}</div>
      <div class="text-ui-muted">{{ LOGIN_REQUIRED_ADVICE }}</div>
    </div>

    <div
      v-for="group in failureGroups"
      :key="group.reason"
      class="px-2.5 py-2 rounded-md border-l-2 border-ui-warning bg-ui-warning-soft"
    >
      <div class="font-medium">{{ group.explanation }}</div>
      <ul class="mt-0.5 text-ui-muted">
        <li v-for="(name, index) in group.names" :key="index" class="flex gap-2 break-words">
          <span class="cmd-mono text-ui-warning">✗</span>
          <span class="min-w-0">{{ name }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import type { DownloadFailure } from "@shared/downloadFailure"
import { groupFailures, LOGIN_REQUIRED_ADVICE, LOGIN_REQUIRED_TITLE } from "../../core/failures"

const props = defineProps<{ failures: DownloadFailure[]; loginRequired: boolean }>()

const failureGroups = computed(() => groupFailures(props.failures))
</script>

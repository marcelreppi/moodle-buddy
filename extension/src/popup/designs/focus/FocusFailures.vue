<template>
  <div class="space-y-2 text-left text-[14px]">
    <div v-if="loginRequired" role="alert" class="px-4 py-3 rounded-xl bg-ui-danger-soft">
      <div class="font-semibold text-ui-danger">{{ LOGIN_REQUIRED_TITLE }}</div>
      <div class="text-ui-muted">{{ LOGIN_REQUIRED_ADVICE }}</div>
      <ul v-if="loginFailureNames.length > 0" class="mt-1.5 text-ui-muted">
        <li v-for="(name, index) in loginFailureNames" :key="index" class="break-words">
          {{ name }}
        </li>
      </ul>
    </div>
    <div
      v-for="group in otherGroups"
      :key="group.reason"
      class="px-4 py-3 rounded-xl bg-ui-warning-soft"
    >
      <div class="font-semibold">{{ group.explanation }}</div>
      <ul class="mt-0.5 text-ui-muted">
        <li v-for="(name, index) in group.names" :key="index" class="break-words">{{ name }}</li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import type { DownloadFailure } from "@shared/downloadFailure"
import {
  type FailureGroup,
  groupFailures,
  isLoginFailure,
  LOGIN_REQUIRED_ADVICE,
  LOGIN_REQUIRED_TITLE,
} from "../../core/failures"

const props = defineProps<{ failures: DownloadFailure[]; loginRequired: boolean }>()

const failureGroups = computed(() => groupFailures(props.failures))
const isExplainedByLoginCard = (group: FailureGroup) => props.loginRequired && isLoginFailure(group)
const otherGroups = computed(() =>
  failureGroups.value.filter((group) => !isExplainedByLoginCard(group))
)
const loginFailureNames = computed(() =>
  failureGroups.value.filter(isExplainedByLoginCard).flatMap((group) => group.names)
)
</script>

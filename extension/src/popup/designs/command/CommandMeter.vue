<template>
  <div
    class="cmd-meter"
    role="progressbar"
    aria-valuemin="0"
    :aria-valuemax="FULL_PERCENT"
    :aria-valuenow="percent"
  >
    <span v-for="segment in segments" :key="segment" :data-filled="segment <= filledCount"></span>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"

const FULL_PERCENT = 100
const DEFAULT_SEGMENT_COUNT = 32

const props = withDefaults(defineProps<{ percent: number; segments?: number }>(), {
  segments: DEFAULT_SEGMENT_COUNT,
})

const filledCount = computed(() => Math.round((props.percent / FULL_PERCENT) * props.segments))
</script>

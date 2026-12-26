<template>
  <div>
    <div class="flex items-center justify-between mb-1">
      <span class="font-semibold">Activity</span>
      <button
        class="btn btn-xs btn-ghost"
        :disabled="newestFirst.length === 0"
        @click="clearDevLog"
      >
        Clear
      </button>
    </div>
    <ul
      class="h-32 p-1 overflow-y-auto font-mono text-xs text-left break-words bg-base-200 rounded"
    >
      <li v-if="newestFirst.length === 0" class="text-gray-500">Nothing happened yet</li>
      <li v-for="(entry, index) in newestFirst" :key="index">
        <span class="text-gray-500">{{ formatTime(entry.loggedAtMillis) }}</span>
        {{ entry.text }}
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue"
import { type DevLogEntry, clearDevLog, loadDevLog, onDevLogChange } from "@shared/devLog"
import { formatTime } from "../formatTime"

const entries = ref<DevLogEntry[]>([])
const newestFirst = computed(() => [...entries.value].reverse())

async function refresh() {
  entries.value = await loadDevLog()
}

onDevLogChange(refresh)
refresh()
</script>

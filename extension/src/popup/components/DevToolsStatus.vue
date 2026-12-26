<template>
  <dl class="grid grid-cols-2 gap-x-2 text-xs text-left">
    <template v-for="{ label, value } in rows" :key="label">
      <dt class="text-gray-500">{{ label }}</dt>
      <dd>{{ value }}</dd>
    </template>
  </dl>
</template>

<script setup lang="ts">
import { computed, ref } from "vue"
import type { ExtensionStorage } from "@types"
import { formatTime } from "../formatTime"

const storage = ref<ExtensionStorage>()

const rows = computed(() => {
  if (!storage.value) return []

  const { options, overviewCourseLinks, lastBackgroundScanMillis, nUpdates } = storage.value
  const { enableBackgroundScanning, backgroundScanInterval } = options
  const scanInterval = `every ${backgroundScanInterval} min`
  return [
    { label: "Background scanning", value: enableBackgroundScanning ? scanInterval : "off" },
    { label: "Last scan or reset", value: formatTime(lastBackgroundScanMillis) },
    { label: "Courses to scan", value: overviewCourseLinks.length },
    { label: "Updates found", value: nUpdates },
    { label: "Login needed", value: storage.value.backgroundScanNeedsLogin ? "yes" : "no" },
  ]
})

async function refresh() {
  storage.value = (await chrome.storage.local.get()) as ExtensionStorage
}

chrome.storage.local.onChanged.addListener(refresh)
refresh()
</script>

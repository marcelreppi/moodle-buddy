<template>
  <label class="design-switcher">
    <span>Design preview</span>
    <select :value="currentId" @change="onChange">
      <option v-for="design in DESIGNS" :key="design.id" :value="design.id">
        {{ design.name }} – {{ design.tagline }}
      </option>
    </select>
  </label>
</template>

<script setup lang="ts">
import { DESIGNS } from "./meta"

defineProps<{ currentId: string }>()

const emit = defineEmits<{
  (e: "switch", designId: string): void
}>()

function onChange(event: Event) {
  emit("switch", (event.target as HTMLSelectElement).value)
}
</script>

<style scoped>
.design-switcher {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 10px;
  font-size: 11px;
  font-weight: 500;
  color: #e5e7eb;
  background: #18181b;
  white-space: nowrap;
}

.design-switcher select {
  flex: 1;
  min-width: 0;
  padding: 2px 4px;
  font-size: 11px;
  color: #f4f4f5;
  background: #27272a;
  border: 1px solid #3f3f46;
  border-radius: 4px;
}
</style>

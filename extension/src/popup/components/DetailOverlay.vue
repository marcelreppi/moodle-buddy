<template>
  <div
    class="absolute left-0 top-0 flex flex-col w-full h-full bg-white rounded shadow-custom py-3"
  >
    <XMarkIcon
      class="w-7 absolute right-5 top-3 stroke-current hover:text-mb-red hover:cursor-pointer"
      @click="toggleDetails"
    ></XMarkIcon>
    <div class="pl-8 pr-12 space-y-2 overflow-auto scrollbar">
      <div v-for="group in visibleGroups" :key="group.name">
        <div class="font-bold">{{ group.name }}</div>
        <div class="pl-3 break-normal">
          <div v-for="(resource, i) in group.resources" :key="i">
            <div class="inline-block right-arrow"></div>
            {{ resource.name }} {{ getHintText(resource) }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Resource } from "types"
import { computed } from "vue"
import { getVisibleResourceGroups } from "../resourceGroups"
import { XMarkIcon } from "@heroicons/vue/24/outline"

const props = defineProps<{
  resources: Resource[]
  toggleDetails: () => void
}>()

const visibleGroups = computed(() => getVisibleResourceGroups(props.resources))

const getHintText = (r: Resource) => {
  if (r.isNew) return "(new)"
  if (r.isUpdated) return "(updated)"
  if (r.isReappeared) return "(reappeared)"
  return ""
}
</script>

<style>
.right-arrow {
  width: 0;
  height: 0;
  border-top: 3px solid transparent;
  border-bottom: 3px solid transparent;
  border-left: 6px solid var(--mb-red);
  margin-bottom: 3px;
  margin-right: 2px;
}
</style>

<template>
  <label
    class="group flex items-start gap-2.5 px-3 py-[5px] cursor-pointer hover:bg-ui-raised"
    :class="{ 'opacity-50': disabled }"
  >
    <input
      class="mt-[2px]"
      type="checkbox"
      :checked="resource.selected"
      :disabled="disabled"
      @change="emit('toggle')"
    />
    <component :is="icon" class="size-4 mt-[1px] shrink-0 text-ui-subtle" />
    <span class="flex-1 min-w-0 break-words">{{ resource.name }}</span>
    <span v-if="updateLabel" class="slate-badge mt-[1px]">{{ updateLabel }}</span>
    <button
      class="slate-icon-button -my-1 -mr-1.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
      title="Open in Moodle"
      @click.prevent="emit('open')"
    >
      <ArrowTopRightOnSquareIcon class="size-3.5" />
    </button>
  </label>
</template>

<script setup lang="ts">
import { computed } from "vue"
import {
  ArrowTopRightOnSquareIcon,
  DocumentIcon,
  FilmIcon,
  FolderIcon,
} from "@heroicons/vue/20/solid"
import { Resource } from "@types"
import { isFolder, isVideoServiceVideo } from "@shared/resourceHelpers"
import { getUpdateLabel } from "../../core/labels"

const props = defineProps<{ resource: Resource; disabled: boolean }>()

const emit = defineEmits<{
  (e: "toggle"): void
  (e: "open"): void
}>()

const icon = computed(() => {
  if (isFolder(props.resource)) return FolderIcon
  if (isVideoServiceVideo(props.resource)) return FilmIcon
  return DocumentIcon
})
const updateLabel = computed(() => getUpdateLabel(props.resource))
</script>

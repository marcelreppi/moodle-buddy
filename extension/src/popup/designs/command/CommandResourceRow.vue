<template>
  <div
    class="cmd-row"
    role="option"
    :id="rowId"
    :aria-selected="isSelected"
    :aria-disabled="disabled"
    :data-cursor="isCursor"
    @click="emit('toggle')"
  >
    <span class="cmd-tick" :data-checked="isSelected">
      <CheckIcon class="size-3" />
    </span>
    <component :is="icon" class="size-3.5 mt-[2px] shrink-0 text-ui-subtle" />
    <span class="flex-1 min-w-0 break-words">{{ resource.name }}</span>
    <span v-if="tag" class="cmd-tag cmd-mono">{{ tag }}</span>
    <button
      class="cmd-row-action"
      type="button"
      tabindex="-1"
      title="Open in Moodle"
      @click.stop="emit('open')"
    >
      <ArrowTopRightOnSquareIcon class="size-3.5" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import {
  ArrowTopRightOnSquareIcon,
  CheckIcon,
  DocumentIcon,
  FilmIcon,
  FolderIcon,
} from "@heroicons/vue/16/solid"
import { Resource } from "@types"
import { isFolder, isVideoServiceVideo } from "@shared/resourceHelpers"
import { CURSOR_ROW_ID } from "./ids"

const NEW_TAG = "NEW"
const UPDATED_TAG = "UPD"

const props = defineProps<{ resource: Resource; isCursor: boolean; disabled: boolean }>()

const emit = defineEmits<{
  (e: "toggle"): void
  (e: "open"): void
}>()

const isSelected = computed(() => props.resource.selected ?? false)
const rowId = computed(() => (props.isCursor ? CURSOR_ROW_ID : undefined))
const icon = computed(() => {
  if (isFolder(props.resource)) return FolderIcon
  if (isVideoServiceVideo(props.resource)) return FilmIcon
  return DocumentIcon
})
const tag = computed(() => {
  if (props.resource.isNew) return NEW_TAG
  if (props.resource.isUpdated) return UPDATED_TAG
  return ""
})
</script>

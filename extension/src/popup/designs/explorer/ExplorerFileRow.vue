<template>
  <div
    class="ex-row"
    role="treeitem"
    tabindex="0"
    :aria-selected="isSelected"
    @click="emit('toggle')"
    @keydown.space.prevent="emit('toggle')"
  >
    <explorer-tick
      :state="tickState"
      :disabled="disabled"
      :label="fileName"
      @toggle="emit('toggle')"
    />
    <component :is="icon" class="size-4 shrink-0 text-ui-subtle" />
    <span class="ex-name">{{ fileName }}</span>
    <ExclamationTriangleIcon
      v-if="isFailed"
      class="size-4 shrink-0 text-ui-warning"
      title="This file did not arrive"
    />
    <span v-if="marker" class="ex-marker">{{ marker }}</span>
    <span class="ex-row-actions">
      <button class="ex-tool" title="Open in Moodle" @click.stop="emit('open')">
        <ArrowTopRightOnSquareIcon class="size-3.5" />
      </button>
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import {
  ArchiveBoxIcon,
  ArrowTopRightOnSquareIcon,
  DocumentIcon,
  ExclamationTriangleIcon,
  FilmIcon,
  FolderIcon,
} from "@heroicons/vue/16/solid"
import { Resource } from "@types"
import { isFolder, isVideoServiceVideo } from "@shared/resourceHelpers"
import { SELECTION_STATE } from "../../core/selection"
import ExplorerTick from "./ExplorerTick.vue"

const NEW_MARKER = "NEW"
const UPDATED_MARKER = "UPD"

const props = defineProps<{
  resource: Resource
  fileName: string
  isZipped: boolean
  isFailed: boolean
  disabled: boolean
}>()

const emit = defineEmits<{
  (e: "toggle"): void
  (e: "open"): void
}>()

const isSelected = computed(() => props.resource.selected ?? false)
const tickState = computed(() => (isSelected.value ? SELECTION_STATE.ALL : SELECTION_STATE.NONE))

const icon = computed(() => {
  if (isFolder(props.resource) && props.isZipped) return ArchiveBoxIcon
  if (isFolder(props.resource)) return FolderIcon
  if (isVideoServiceVideo(props.resource)) return FilmIcon
  return DocumentIcon
})

const marker = computed(() => {
  if (props.resource.isNew) return NEW_MARKER
  if (props.resource.isUpdated) return UPDATED_MARKER
  return ""
})
</script>

<template>
  <nav class="ex-pathbar ex-mono" aria-label="Where the files are saved">
    <FolderOpenIcon class="size-3.5 shrink-0 text-ui-subtle" />
    <div class="flex flex-wrap items-center gap-x-1 min-w-0">
      <template v-for="item in items" :key="item.key">
        <ChevronRightIcon v-if="item.hasSeparator" class="size-3 shrink-0 text-ui-subtle" />
        <span class="min-w-0 truncate max-w-[230px]" :class="item.textClass">{{ item.text }}</span>
      </template>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { computed } from "vue"
import { ChevronRightIcon, FolderOpenIcon } from "@heroicons/vue/16/solid"

const LAST_SEGMENT_CLASS = "font-semibold text-ui-text"

const props = defineProps<{ segments: string[] }>()

const items = computed(() =>
  props.segments.map((text, index) => {
    const isLastSegment = index === props.segments.length - 1
    return {
      key: `${index}-${text}`,
      text,
      hasSeparator: index > 0,
      textClass: isLastSegment ? LAST_SEGMENT_CLASS : "",
    }
  })
)
</script>

<template>
  <div class="flex flex-col items-center px-9 py-8 text-center bg-ui-surface">
    <component :is="icon" class="size-9" :class="iconClass" />
    <div class="mt-2 text-[14px] font-semibold">{{ title }}</div>
    <p class="mt-1 text-ui-muted">{{ text }}</p>
    <div class="mt-3 empty:hidden"><slot></slot></div>
  </div>
</template>

<script setup lang="ts">
import type { Component } from "vue"

const DEFAULT_ICON_CLASS = "text-ui-border-strong"

withDefaults(defineProps<{ icon: Component; title: string; text: string; iconClass?: string }>(), {
  iconClass: DEFAULT_ICON_CLASS,
})
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    :fill="icon.solid ? 'currentColor' : 'none'"
    :stroke="icon.solid ? 'none' : 'currentColor'"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path v-for="d in icon.paths" :key="d" :d="d" />
  </svg>
</template>

<script setup lang="ts">
const props = defineProps<{ name: IconName }>()

const icon = computed<Icon>(() => ICONS[props.name])
</script>

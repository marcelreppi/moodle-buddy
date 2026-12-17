<template>
  <button class="cmd-hint cmd-mono" type="button" :disabled="disabled">
    <kbd class="cmd-kbd">{{ keys }}</kbd>
    <span>{{ label }}</span>
  </button>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ keys: string; label: string; disabled?: boolean }>(), {
  disabled: false,
})
</script>

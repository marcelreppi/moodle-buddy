<template>
  <input
    type="checkbox"
    tabindex="-1"
    :checked="isChecked"
    :indeterminate="isPartlyChecked"
    :disabled="disabled"
    :aria-label="label"
    @click.stop
    @change="emit('toggle')"
  />
</template>

<script setup lang="ts">
import { computed } from "vue"
import { SELECTION_STATE, SelectionState } from "../../core/selection"

const props = defineProps<{ state: SelectionState; disabled: boolean; label: string }>()

const emit = defineEmits<{
  (e: "toggle"): void
}>()

const isChecked = computed(() => props.state === SELECTION_STATE.ALL)
const isPartlyChecked = computed(() => props.state === SELECTION_STATE.SOME)
</script>

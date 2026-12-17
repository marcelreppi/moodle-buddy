<template>
  <template v-if="designComponent">
    <design-switcher v-if="!isChosenByQuery" :current-id="designId" @switch="switchDesign" />
    <component :is="designComponent" />
  </template>
</template>

<script setup lang="ts">
import { computed } from "vue"
import DesignSwitcher from "./designs/DesignSwitcher.vue"
import { DESIGN_COMPONENTS } from "./designs/registry"
import { useDesign } from "./designs/useDesign"

const { design, isChosenByQuery, switchDesign } = useDesign()

const designId = computed(() => design.value?.id ?? "")

const designComponent = computed(() => {
  if (design.value === undefined) return undefined
  return DESIGN_COMPONENTS[design.value.id]
})
</script>

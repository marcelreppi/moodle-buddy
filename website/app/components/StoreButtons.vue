<template>
  <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
    <a
      v-for="store in EXTENSION_STORES"
      :key="store.id"
      class="btn store-btn"
      :data-store="store.id"
      :data-umami-event="store.event"
      :data-umami-event-position="position"
      target="_blank"
      rel="noopener noreferrer"
      :href="store.href"
    >
      <span class="grid size-7 place-items-center rounded-full bg-white">
        <img :src="store.icon" alt="" width="20" height="20" class="size-5" />
      </span>
      {{ store.buttonLabel }}
    </a>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  /** Where on the page the buttons are, sent along with the click event. */
  position: string
}>()
</script>

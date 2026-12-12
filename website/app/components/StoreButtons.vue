<template>
  <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
    <a
      v-for="store in STORES"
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
      {{ store.label }}
    </a>
  </div>
</template>

<script setup lang="ts">
import chromeIcon from "~/assets/images/chrome.webp"
import firefoxIcon from "~/assets/images/firefox.webp"
import { CHROME_STORE_URL, FIREFOX_STORE_URL } from "~~/constants"

defineProps<{
  /** Where on the page the buttons are, sent along with the click event. */
  position: string
}>()

const STORES = [
  {
    id: "chrome",
    label: "Add to Chrome",
    event: "chrome-download",
    href: CHROME_STORE_URL,
    icon: chromeIcon,
  },
  {
    id: "firefox",
    label: "Add to Firefox",
    event: "firefox-download",
    href: FIREFOX_STORE_URL,
    icon: firefoxIcon,
  },
]
</script>

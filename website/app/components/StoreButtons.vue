<template>
  <div class="grid max-w-[27rem] grid-cols-2 gap-3">
    <div v-for="store in STORES" :key="store.id" :data-store="store.id">
      <a
        class="btn store-btn w-full gap-1.5 px-1 text-[0.85rem] xs:text-base"
        :data-store="store.id"
        :data-umami-event="store.event"
        :data-umami-event-position="position"
        target="_blank"
        rel="noopener noreferrer"
        :href="store.href"
      >
        <span class="grid size-6 place-items-center rounded-full bg-white">
          <img :src="store.icon" alt="" width="20" height="20" class="size-5" />
        </span>
        {{ store.label }}
      </a>
      <a
        v-if="position === 'hero' && stats[store.id].rating"
        :href="store.href"
        :data-umami-event="store.id + '-rating'"
        target="_blank"
        rel="noopener noreferrer"
        class="mt-2.5 block rounded-lg text-center"
      >
        <span class="flex items-center justify-center gap-2 font-display text-xl font-black">
          {{ stats[store.id].rating }}
          <span class="sr-only">out of 5 on {{ store.id }}</span>
          <span aria-hidden="true" class="stars" :style="{ '--rating': stats[store.id].rating }">
            ★★★★★
          </span>
        </span>
        <span class="text-muted block text-xs font-medium sm:text-sm">
          {{
            [
              stats[store.id].ratingCount && stats[store.id].ratingCount + " ratings",
              stats[store.id].users && stats[store.id].users + " users",
            ]
              .filter(Boolean)
              .join(" · ")
          }}
        </span>
      </a>
    </div>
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

const stats = useStoreStats()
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
] as const
</script>
<style scoped>
.stars {
  font-size: 1rem;
  background: linear-gradient(90deg, #ed9900 calc(var(--rating) * 20%), var(--line) 0);
  background-clip: text;
  color: transparent;
}
@media (max-width: 23rem) {
  .store-btn {
    font-size: 0.77rem;
  }
}
</style>

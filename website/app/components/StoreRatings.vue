<template>
  <ul v-if="ratings.length > 0" class="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:gap-4">
    <li v-for="rating in ratings" :key="rating.id" :data-store="rating.id">
      <a
        :href="rating.href"
        target="_blank"
        rel="noopener noreferrer"
        :data-umami-event="rating.event"
        data-umami-event-position="ratings"
        class="border-line bg-surface hover:border-ink/40 block h-full rounded-xl border p-3 max-[23rem]:px-2 transition-colors sm:px-5 sm:py-4"
      >
        <span
          class="flex items-center gap-2 text-[0.8125rem] leading-none font-semibold whitespace-nowrap sm:text-sm"
        >
          <img :src="rating.icon" alt="" width="16" height="16" class="size-4" />
          <span class="sm:hidden">{{ rating.browser }}</span>
          <span class="hidden sm:inline">{{ rating.store }}</span>
        </span>
        <span class="mt-2.5 flex items-center gap-1.5 sm:gap-2.5">
          <span class="font-display text-[1.75rem] sm:text-[2rem] leading-none font-black tracking-[-0.03em]">
            {{ rating.rating }}
            <span class="sr-only">out of 5 stars</span>
          </span>
          <span class="stars" :style="{ '--filled': rating.filled }" aria-hidden="true">
            <span class="stars-row">
              <AppIcon v-for="n in 5" :key="n" name="star" />
            </span>
            <span class="stars-row stars-row--filled">
              <AppIcon v-for="n in 5" :key="n" name="star" />
            </span>
          </span>
        </span>
        <span
          v-if="rating.details.length > 0"
          class="text-muted mt-2.5 flex flex-col sm:flex-row sm:flex-wrap gap-x-1.5 gap-y-1 text-[0.8125rem] leading-none font-medium sm:text-sm"
        >
          <span v-for="(detail, index) in rating.details" :key="detail" class="whitespace-nowrap">
            <span v-if="index > 0" aria-hidden="true" class="mr-1 hidden sm:inline">·</span>
            {{ detail }}
          </span>
        </span>
      </a>
    </li>
  </ul>
</template>

<script setup lang="ts">
import chromeIcon from "~/assets/images/chrome.webp"
import firefoxIcon from "~/assets/images/firefox.webp"
import { CHROME_STORE_URL, FIREFOX_STORE_URL } from "~~/constants"

const stats = useStoreStats()

const STORES = [
  {
    id: "chrome",
    browser: "Chrome",
    store: "Chrome Web Store",
    href: CHROME_STORE_URL,
    event: "chrome-download",
    icon: chromeIcon,
  },
  {
    id: "firefox",
    browser: "Firefox",
    store: "Firefox Add-ons",
    href: FIREFOX_STORE_URL,
    event: "firefox-download",
    icon: firefoxIcon,
  },
] as const

const ratings = computed(() =>
  STORES.flatMap((store) => {
    const { rating, ratingCount, users } = stats.value[store.id]
    if (!rating) return []

    return {
      ...store,
      rating,
      filled: `${(Number.parseFloat(rating) / 5) * 100}%`,
      details: [ratingCount && `${ratingCount} ratings`, users && `${users} users`].filter(
        (detail): detail is string => Boolean(detail)
      ),
    }
  })
)
</script>

<style scoped>
/* Five grey stars with the gold ones on top, cut off at the rating. */
.stars {
  position: relative;
  display: inline-block;
  color: var(--line);
}

.stars-row {
  display: flex;
  gap: 1px;
}

.stars-row svg {
  flex: none;
  width: clamp(0.7rem, 3.8vw, 0.9rem);
  height: auto;
}

@media (min-width: 40rem) {
  .stars-row svg {
    width: 1.05rem;
    height: 1.05rem;
  }
}

.stars-row--filled {
  position: absolute;
  inset: 0;
  width: var(--filled);
  overflow: hidden;
  color: #f2a30f;
}
</style>

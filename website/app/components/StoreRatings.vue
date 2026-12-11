<template>
  <ul v-if="ratings.length > 0" class="flex flex-wrap gap-x-9 gap-y-4">
    <li v-for="rating in ratings" :key="rating.id" :data-store="rating.id">
      <div class="flex items-center gap-1.5">
        <AppIcon name="star" class="text-accent size-[1.05rem]" />
        <span class="font-display text-[1.05rem] leading-none font-extrabold">
          {{ rating.rating }}
          <span class="sr-only">out of 5</span>
        </span>
        <span class="text-[0.95rem] leading-none font-semibold">{{ rating.store }}</span>
      </div>
      <p v-if="rating.details" class="text-muted mt-1.5 text-sm leading-none">
        {{ rating.details }}
      </p>
    </li>
  </ul>
</template>

<script setup lang="ts">
const stats = useStoreStats()

function describe(ratingCount?: string, users?: string): string {
  return [ratingCount && `${ratingCount} ratings`, users && `${users} users`]
    .filter(Boolean)
    .join(" · ")
}

const ratings = [
  { id: "chrome", store: "Chrome Web Store", ...stats.chrome },
  { id: "firefox", store: "Firefox Add-ons", ...stats.firefox },
]
  .filter((store) => store.rating)
  .map((store) => ({ ...store, details: describe(store.ratingCount, store.users) }))
</script>

<template>
  <section class="border-line bg-surface border-y">
    <div
      class="page-container flex flex-col items-start gap-5 py-7 md:flex-row md:items-center md:justify-between md:py-9"
    >
      <div>
        <h2 class="text-2xl leading-tight font-extrabold tracking-[-0.03em] sm:text-3xl">
          Made by a student, free for everyone
        </h2>
        <p class="text-muted mt-2 flex items-center gap-2 text-base">
          <AppIcon name="code" class="text-accent size-5 shrink-0" />
          Open source under the AGPL-3.0 license.
        </p>
      </div>
      <a
        :href="GITHUB_URL"
        target="_blank"
        rel="noopener noreferrer"
        data-umami-event="github"
        data-umami-event-position="open-source"
        class="btn btn-secondary shrink-0 px-4 py-2.5 text-[0.95rem]"
      >
        <AppIcon name="github" class="size-5" />
        View on GitHub
        <span v-if="stars" class="text-muted flex items-center gap-1 font-semibold">
          <AppIcon name="star" class="size-3.5" />
          {{ stars }}
          <span class="sr-only">stars</span>
        </span>
      </a>
    </div>
  </section>
</template>

<script setup lang="ts">
import { GITHUB_URL } from "~~/constants"

const stats = useStoreStats()
const stars = computed(() => stats.value.github.stars)
</script>

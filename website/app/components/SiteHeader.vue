<template>
  <header class="border-line/80 bg-canvas/85 sticky top-0 z-40 border-b backdrop-blur-md">
    <div class="page-container flex h-16 items-center gap-4">
      <NuxtLink
        to="/"
        data-umami-event="navbar-icon"
        class="font-display flex items-center gap-2.5 text-lg font-extrabold tracking-[-0.02em] whitespace-nowrap"
      >
        <BrandLogo class="size-7" />
        Moodle Buddy
      </NuxtLink>

      <nav v-if="!minimal" aria-label="Main" class="ml-auto hidden md:block">
        <ul class="text-muted flex items-center gap-7 text-[0.95rem] font-medium">
          <li v-for="link in LINKS" :key="link.to">
            <NuxtLink :to="link.to" :data-umami-event="link.event" class="hover:text-ink">
              {{ link.label }}
            </NuxtLink>
          </li>
        </ul>
      </nav>

      <div v-if="!minimal" class="ml-auto flex items-center gap-2 md:ml-3">
        <a
          :href="GITHUB_URL"
          target="_blank"
          rel="noopener noreferrer"
          data-umami-event="github"
          data-umami-event-position="navbar"
          class="text-muted hover:text-ink flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold"
        >
          <AppIcon name="github" class="size-[1.35rem]" />
          <span class="sr-only">Moodle Buddy on GitHub</span>
          <span v-if="stars" class="hidden items-center gap-1 sm:flex">
            <AppIcon name="star" class="size-3" />
            {{ stars }}
            <span class="sr-only">stars</span>
          </span>
        </a>
        <NuxtLink
          to="/#download"
          data-umami-event="navbar-download"
          class="btn btn-primary px-4 py-2 text-[0.95rem]"
        >
          Install
        </NuxtLink>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import { GITHUB_URL } from "~~/constants"

const stats = useStoreStats()
const stars = computed(() => stats.value.github.stars)

defineProps<{
  /** Shows only the logo, for pages the extension opens on its own. */
  minimal?: boolean
}>()

const LINKS = [
  { label: "Features", to: "/#about", event: "navbar-about" },
  { label: "FAQ", to: "/#faq", event: "navbar-faq" },
  { label: "Contact", to: "/#contact", event: "navbar-contact" },
]
</script>

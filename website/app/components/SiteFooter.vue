<template>
  <footer class="border-line border-t">
    <div class="page-container py-12 sm:py-14">
      <div v-if="!minimal" class="grid grid-cols-2 gap-10 pb-12 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div class="col-span-2 md:col-span-1">
          <NuxtLink
            to="/"
            class="font-display flex w-fit items-center gap-2.5 text-lg font-extrabold tracking-[-0.02em]"
          >
            <BrandLogo class="size-7" />
            Moodle Buddy
          </NuxtLink>
          <p class="text-muted mt-4 max-w-xs text-[0.95rem]">
            Mass file download and notifications for the Moodle learning management platform.
          </p>
        </div>

        <nav v-for="group in GROUPS" :key="group.title" :aria-label="group.title">
          <h2 class="font-display text-sm font-bold tracking-[0.08em] uppercase">
            {{ group.title }}
          </h2>
          <ul class="text-muted mt-4 space-y-2.5 text-[0.95rem]">
            <li v-for="link in group.links" :key="link.label">
              <a
                v-if="link.href"
                :href="link.href"
                :target="link.href.startsWith('http') ? '_blank' : undefined"
                :rel="link.href.startsWith('http') ? 'noopener noreferrer' : undefined"
                :data-umami-event="link.event"
                :data-umami-event-position="link.event ? 'footer' : undefined"
                class="hover:text-ink"
              >
                {{ link.label }}
              </a>
              <NuxtLink v-else :to="link.to" class="hover:text-ink">{{ link.label }}</NuxtLink>
            </li>
          </ul>
        </nav>
      </div>

      <div
        class="text-muted flex flex-col gap-3 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-8"
        :class="{ 'border-line border-t pt-8': !minimal }"
      >
        <p class="max-w-2xl">
          Unofficial extension made by
          <a
            class="hover:text-ink underline underline-offset-4"
            href="https://twitter.com/marcelreppi"
          >
            marcelreppi
          </a>
          . Moodle Buddy is not affiliated with or endorsed by Moodle. Moodle is a registered
          trademark of Moodle Pty Ltd.
        </p>
        <p v-if="minimal" class="flex shrink-0 gap-5">
          <slot />
          <NuxtLink to="/privacy" class="hover:text-ink underline underline-offset-4">
            Privacy Statement
          </NuxtLink>
        </p>
      </div>
    </div>
  </footer>
</template>

<script setup lang="ts">
import { CHROME_STORE_URL, CONTACT_EMAIL, FIREFOX_STORE_URL, GITHUB_URL } from "~~/constants"

defineProps<{
  /** Leaves out the link columns, for pages the extension opens on its own. */
  minimal?: boolean
}>()

interface FooterLink {
  label: string
  to?: string
  href?: string
  event?: string
}

const GROUPS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Product",
    links: [
      { label: "How it works", to: "/#how-it-works" },
      { label: "Features", to: "/#about" },
      { label: "FAQ", to: "/#faq" },
    ],
  },
  {
    title: "Install",
    links: [
      { label: "Chrome Web Store", href: CHROME_STORE_URL, event: "chrome-download" },
      { label: "Firefox Add-ons", href: FIREFOX_STORE_URL, event: "firefox-download" },
    ],
  },
  {
    title: "Project",
    links: [
      { label: "GitHub", href: GITHUB_URL, event: "github" },
      { label: "Contact", href: `mailto:${CONTACT_EMAIL}`, event: "email" },
      { label: "Privacy Statement", to: "/privacy" },
    ],
  },
]
</script>

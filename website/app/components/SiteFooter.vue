<template>
  <footer class="border-line border-t">
    <div class="page-container py-9 sm:py-10">
      <div
        v-if="!minimal"
        class="flex flex-col gap-5 pb-7 md:flex-row md:items-center md:justify-between"
      >
        <NuxtLink
          to="/"
          class="font-display flex w-fit items-center gap-2.5 text-lg font-extrabold tracking-[-0.02em]"
        >
          <BrandLogo class="size-7" />
          Moodle Buddy
        </NuxtLink>

        <nav aria-label="Footer">
          <ul class="text-muted flex flex-wrap gap-x-6 gap-y-2 text-[0.95rem]">
            <li v-for="link in LINKS" :key="link.label">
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
        :class="{ 'border-line border-t pt-7': !minimal }"
      >
        <!-- prettier-ignore -->
        <p class="max-w-2xl">
          Unofficial extension made by
          <a
            class="hover:text-ink underline underline-offset-4"
            href="https://twitter.com/marcelreppi"
          >marcelreppi</a>. Moodle Buddy is not affiliated with or endorsed by Moodle. Moodle is a registered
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
import {
  CHROME_STORE_URL,
  CONTACT_EMAIL,
  FIREFOX_STORE_URL,
  GITHUB_URL,
  GUIDE_PATHS,
} from "~~/constants"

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

const LINKS: FooterLink[] = [
  { label: "Guide", to: GUIDE_PATHS.en },
  { label: "Anleitung (Deutsch)", to: GUIDE_PATHS.de },
  { label: "Chrome Web Store", href: CHROME_STORE_URL, event: "chrome-download" },
  { label: "Firefox Add-ons", href: FIREFOX_STORE_URL, event: "firefox-download" },
  { label: "GitHub", href: GITHUB_URL, event: "github" },
  { label: "Contact", href: `mailto:${CONTACT_EMAIL}`, event: "email" },
  { label: "Privacy Statement", to: "/privacy" },
]
</script>

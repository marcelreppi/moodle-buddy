<template>
  <footer :id="minimal ? undefined : 'contact'" class="border-line border-t">
    <div class="page-container py-6">
      <div
        v-if="!minimal"
        class="flex flex-col gap-3 pb-4 md:flex-row md:items-center md:justify-between"
      >
        <div>
          <h2 class="text-lg font-extrabold">Questions or feedback?</h2>
          <div class="flex flex-wrap gap-x-4 text-base">
            <a data-umami-event="email" class="text-link" :href="`mailto:${CONTACT_EMAIL}`">
              {{ CONTACT_EMAIL }}
            </a>
            <a data-umami-event="github-issues" class="text-link" :href="`${GITHUB_URL}/issues`">
              Report a bug
            </a>
          </div>
        </div>
        <ShareButton />
      </div>

      <div
        class="text-muted flex flex-col gap-3 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-8"
        :class="{ 'border-line border-t pt-4': !minimal }"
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
        <p class="flex shrink-0 gap-5">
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
import { CONTACT_EMAIL, GITHUB_URL } from "~~/constants"

defineProps<{
  /** Leaves out the link columns, for pages the extension opens on its own. */
  minimal?: boolean
}>()
</script>

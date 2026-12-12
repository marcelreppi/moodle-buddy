<template>
  <section id="contact" class="border-line bg-surface border-t">
    <div
      class="page-container flex flex-col gap-5 py-9 sm:py-10 lg:flex-row lg:items-center lg:justify-between"
    >
      <div>
        <h2 class="text-xl font-extrabold tracking-[-0.02em]">Questions, feedback or a bug?</h2>
        <!-- prettier-ignore -->
        <p class="text-muted mt-1.5">
          Write to
          <a data-umami-event="email" class="text-link" :href="`mailto:${CONTACT_EMAIL}`">{{ CONTACT_EMAIL }}</a>
          or open an
          <a
            class="text-link"
            target="_blank"
            rel="noopener noreferrer"
            data-umami-event="github-issues"
            :href="`${GITHUB_URL}/issues`"
          >issue on GitHub</a>.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span class="font-display text-sm font-bold tracking-[0.08em] uppercase">Share</span>
        <ShareLinks />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { CONTACT_EMAIL, GITHUB_URL } from "~~/constants"
</script>

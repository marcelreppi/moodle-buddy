<template>
  <section id="contact" class="border-line bg-surface border-t">
    <div class="page-container grid gap-x-10 gap-y-12 py-16 sm:grid-cols-2 sm:py-20 lg:grid-cols-3">
      <div>
        <p class="eyebrow">Contact</p>
        <h2 class="mt-4 text-2xl font-extrabold tracking-[-0.02em]">Questions or feedback?</h2>
        <p class="text-muted mt-2.5">
          Send an e-mail to
          <a data-umami-event="email" class="text-link" :href="`mailto:${CONTACT_EMAIL}`">
            {{ CONTACT_EMAIL }}
          </a>
        </p>
      </div>

      <div>
        <p class="eyebrow">Issues</p>
        <h2 class="mt-4 text-2xl font-extrabold tracking-[-0.02em]">Found a bug?</h2>
        <p class="text-muted mt-2.5">
          Bug reports and feature requests are welcome as an
          <a
            class="text-link"
            target="_blank"
            rel="noopener noreferrer"
            data-umami-event="github-issues"
            :href="`${GITHUB_URL}/issues`"
          >
            issue on GitHub
          </a>
          .
        </p>
      </div>

      <div>
        <p class="eyebrow">Share</p>
        <h2 class="mt-4 text-2xl font-extrabold tracking-[-0.02em]">Spread the word</h2>
        <p class="text-muted mt-2.5">Share it with your fellow students or colleagues!</p>
        <ShareLinks class="mt-5" />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { CONTACT_EMAIL, GITHUB_URL } from "~~/constants"
</script>

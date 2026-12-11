<template>
  <section class="border-line bg-surface border-y">
    <div class="page-container py-20 sm:py-24">
      <p class="eyebrow">Privacy and open source</p>
      <h2 class="section-heading mt-4 max-w-2xl">Nothing to hide</h2>

      <div class="mt-12 grid max-w-2xl gap-x-10 gap-y-12 lg:max-w-none lg:grid-cols-3">
        <div>
          <AppIcon name="user" class="text-accent size-7" />
          <h3 class="mt-4 text-xl font-extrabold tracking-[-0.02em]">No account, no sign-up</h3>
          <p class="text-muted mt-2.5">
            Moodle Buddy works with the Moodle session that is already open in your browser. It
            never asks for your Moodle password.
          </p>
        </div>

        <div>
          <AppIcon name="shield" class="text-accent size-7" />
          <h3 class="mt-4 text-xl font-extrabold tracking-[-0.02em]">Anonymous usage data only</h3>
          <p class="text-muted mt-2.5">
            To find errors and improve features, Moodle Buddy collects anonymous usage data. It is
            not shared, sold or leased, and you can switch it off in the options.
          </p>
          <NuxtLink to="/privacy" class="text-link mt-4 inline-block">
            Read the privacy statement
          </NuxtLink>
        </div>

        <div>
          <AppIcon name="code" class="text-accent size-7" />
          <h3 class="mt-4 text-xl font-extrabold tracking-[-0.02em]">Open source</h3>
          <p class="text-muted mt-2.5">
            The whole extension is public on GitHub under the AGPL-3.0 license. Read the code,
            report a bug or contribute.
          </p>
          <a
            :href="GITHUB_URL"
            target="_blank"
            rel="noopener noreferrer"
            data-umami-event="github"
            data-umami-event-position="open-source"
            class="btn btn-secondary mt-5 px-4 py-2.5 text-[0.95rem]"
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
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { GITHUB_URL } from "~~/constants"

const { stars } = useStoreStats().github
</script>

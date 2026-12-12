<template>
  <section class="border-line bg-surface border-y">
    <div class="page-container py-7 lg:py-8">
      <h2 class="sr-only">How it works</h2>
      <ol class="grid gap-x-10 gap-y-4 lg:grid-cols-3">
        <li v-for="(step, index) in STEPS" :key="step" class="flex items-center gap-3.5">
          <span
            class="bg-brand font-display grid size-7 shrink-0 place-items-center text-[0.95rem] font-extrabold text-white"
          >
            {{ index + 1 }}
          </span>
          <span class="leading-snug font-semibold">{{ step }}</span>
        </li>
      </ol>
    </div>
  </section>
</template>

<script setup lang="ts">
const STEPS = [
  "Add Moodle Buddy to your browser",
  "Open a Moodle course or your dashboard",
  "Click the Moodle Buddy icon and download",
]
</script>

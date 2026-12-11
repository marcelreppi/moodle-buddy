<template>
  <section id="faq">
    <div
      class="page-container grid gap-x-16 gap-y-10 py-20 sm:py-28 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
    >
      <div>
        <p class="eyebrow">FAQ</p>
        <h2 class="section-heading mt-4">Good to know</h2>
        <p class="text-muted mt-5 max-w-sm text-lg">
          Something else on your mind? Write to
          <a
            class="text-link"
            data-umami-event="email"
            data-umami-event-position="faq"
            :href="`mailto:${CONTACT_EMAIL}`"
          >
            {{ CONTACT_EMAIL }}
          </a>
          .
        </p>
      </div>

      <div class="border-line border-t">
        <details v-for="item in FAQ" :key="item.question" class="border-line group border-b">
          <summary
            class="font-display flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-bold tracking-[-0.01em] [&::-webkit-details-marker]:hidden"
          >
            {{ item.question }}
            <AppIcon
              name="plus"
              class="text-accent size-5 shrink-0 transition-transform duration-200 group-open:rotate-45"
            />
          </summary>
          <p class="text-muted -mt-1 max-w-2xl pr-10 pb-6">
            {{ item.answer }}
            <NuxtLink v-if="item.privacyLink" to="/privacy" class="text-link">
              Privacy statement
            </NuxtLink>
          </p>
        </details>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { CONTACT_EMAIL } from "~~/constants"

const FAQ = [
  {
    question: "Is Moodle Buddy free?",
    answer:
      "Yes. Moodle Buddy is free and open source. If it saves you time, a rating in the Chrome Web Store or on Firefox Add-ons is very welcome.",
  },
  {
    question: "Does it work with my university's Moodle?",
    answer:
      "Moodle Buddy recognises Moodle pages on its own and works with most Moodle installations: on the dashboard, on course pages, on activity pages such as assignments and on Moodle video pages. If it picks up the wrong course or section names on your Moodle, you can adjust the detection in the options.",
  },
  {
    question: "Where do my files end up?",
    answer:
      "In the default download folder of your browser, inside a folder named after the course. In the options you can add subfolders per section, collect everything in one “Moodle” folder or switch the folders off.",
  },
  {
    question: "How does it notice new files?",
    answer:
      "Every time Moodle Buddy scans a course, it compares the files and activities with what it found the last time. The first scan only records the current state, so updates show up from your next visit on. With background scanning switched on, it also checks the courses on your dashboard regularly while you are logged in.",
  },
  {
    question: "What data does Moodle Buddy collect?",
    answer:
      "Anonymous usage data: the name of an event such as a click on “Download”, its date and time, the browser type, a random browser ID and the Moodle URL. It is used to monitor usage, find errors and improve features, and you can switch it off in the options.",
    privacyLink: true,
  },
  {
    question: "Is this an official Moodle product?",
    answer:
      "No. Moodle Buddy is an independent project, started by a student who was annoyed by downloading files one by one. It is not affiliated with Moodle.",
  },
]
</script>

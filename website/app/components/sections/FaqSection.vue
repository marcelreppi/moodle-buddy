<template>
  <section id="faq">
    <div
      class="page-container grid gap-x-16 gap-y-6 py-14 sm:py-20 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
    >
      <div>
        <p class="eyebrow">FAQ</p>
        <h2 class="section-heading mt-4">Good to know</h2>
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
            <NuxtLink v-if="item.link" :to="item.link.to" class="text-link">
              {{ item.link.label }}
            </NuxtLink>
          </p>
        </details>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { GUIDE_PATHS } from "~~/constants"

interface FaqItem {
  question: string
  answer: string
  link?: { to: string; label: string }
}

const FAQ: FaqItem[] = [
  {
    question: "How do I download all files from a Moodle course?",
    answer:
      "Add Moodle Buddy to Chrome or Firefox, open the course in your Moodle, click the Moodle Buddy icon and then Download.",
    link: { to: GUIDE_PATHS.en, label: "Read the full guide" },
  },
  {
    question: "Does it work with my university's Moodle?",
    answer:
      "Most likely. Moodle Buddy recognises the dashboard, course pages and activity pages such as assignments on its own. If it gets course or section names wrong on your Moodle, you can adjust that in the options. It is tested with Moodle 3.9 to 5.3.",
  },
  {
    question: "Where do my files end up?",
    answer:
      "In the download folder of your browser, in a folder named after the course. You can change the folders in the options.",
  },
  {
    question: "Can I download only the PDFs of a Moodle course?",
    answer:
      "Yes. Open the Detailed tab, type type:pdf into the search, tick All and click Download. This also works for presentations, spreadsheets, videos and other file types, even when the files have no extension in their name.",
  },
  {
    question: "How does it notice new files?",
    answer:
      "It compares a course with what it found on your last visit. The first scan only records the current state, so updates show up from the next visit on.",
  },
  {
    question: "Is Moodle Buddy free?",
    answer:
      "Yes. Moodle Buddy is free for students and teachers, and its source code is public on GitHub.",
  },
  {
    question: "Why does it need access to all websites?",
    answer:
      "Every university runs Moodle at its own address, so there is no fixed list of websites. Moodle Buddy checks whether the page you open is a Moodle page and scans for files only there.",
  },
  {
    question: "Does it need my Moodle password?",
    answer:
      "No. It works in the browser where you are already logged in and never asks for your password. Files go from your Moodle directly to your computer.",
  },
  {
    question: "Is this an official Moodle product?",
    answer: "No. Moodle Buddy is an independent project and is not affiliated with Moodle.",
  },
]
</script>

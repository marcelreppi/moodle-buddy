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
          </p>
        </details>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
const FAQ = [
  {
    question: "Does it work with my university's Moodle?",
    answer:
      "Most likely. Moodle Buddy recognises the dashboard, course pages and activity pages such as assignments on its own. If it gets course or section names wrong on your Moodle, you can adjust that in the options.",
  },
  {
    question: "Where do my files end up?",
    answer:
      "In the download folder of your browser, in a folder named after the course. You can change the folders in the options.",
  },
  {
    question: "How does it notice new files?",
    answer:
      "It compares a course with what it found on your last visit. The first scan only records the current state, so updates show up from the next visit on.",
  },
  {
    question: "Is this an official Moodle product?",
    answer: "No. Moodle Buddy is an independent project and is not affiliated with Moodle.",
  },
]
</script>

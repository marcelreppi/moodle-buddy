<template>
  <section id="about" aria-label="Features" class="page-container py-9 sm:py-14">
    <div class="feature">
      <div>
        <p class="eyebrow">Download and organize</p>
        <h2 class="section-heading mt-3">A tidy folder for every course</h2>
        <p class="text-muted mt-4">
          Save the whole course or pick individual files and folders. Try a layout to see exactly
          where your files will go.
        </p>
      </div>
      <FolderDemo />
    </div>
    <div class="feature border-line my-9 border-y py-9 sm:my-12 sm:py-12">
      <div>
        <p class="eyebrow">Stay up to date</p>
        <h2 class="section-heading mt-3">Your courses at a glance</h2>
        <ul class="mt-5 grid gap-4">
          <li v-for="item in updates" :key="item.title" class="flex items-start gap-3">
            <AppIcon :name="item.icon" class="text-accent mt-1 size-5 shrink-0" />
            <div>
              <h3 class="font-bold">{{ item.title }}</h3>
              <p class="text-muted text-base">{{ item.body }}</p>
            </div>
          </li>
        </ul>
      </div>
      <div class="bg-sunken hidden w-full justify-center rounded-2xl p-6 md:order-first md:flex">
        <img
          src="/product/dashboard.png"
          width="800"
          height="888"
          class="w-80 max-w-full rounded-xl shadow-lg"
          loading="lazy"
          alt="Moodle Buddy showing one new resource in Statistics Basics."
        />
      </div>
    </div>
    <div class="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
      <h2 class="text-2xl font-extrabold tracking-tight">Make it yours</h2>
      <ul class="grid grid-cols-2 gap-4 text-sm font-semibold sm:grid-cols-4 lg:gap-6">
        <li v-for="item in options" :key="item.text" class="flex items-center gap-2">
          <AppIcon :name="item.icon" class="text-accent size-5 shrink-0" />
          {{ item.text }}
        </li>
      </ul>
    </div>
  </section>
</template>
<script setup lang="ts">
const updates = [
  {
    icon: "grid",
    title: "See what changed",
    body: "Open My courses or your dashboard to see updates since your last scan.",
  },
  {
    icon: "bell",
    title: "Checks in the background",
    body: "While you’re logged in, the icon shows how many updates are waiting.",
  },
  {
    icon: "download",
    title: "Download only new files",
    body: "Skip the files you’ve already seen.",
  },
] as const
const options = [
  { icon: "folder", text: "Folders and file names" },
  { icon: "filter", text: "File types and selection" },
  { icon: "bell", text: "Scan frequency" },
  { icon: "sliders", text: "Custom Moodle settings" },
] as const
</script>
<style scoped>
.feature {
  display: grid;
  align-items: center;
  gap: 1.5rem;
}
@media (min-width: 48rem) {
  .feature {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: clamp(2rem, 6vw, 6rem);
  }
}
</style>

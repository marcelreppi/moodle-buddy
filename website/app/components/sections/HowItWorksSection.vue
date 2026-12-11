<template>
  <section id="how-it-works" class="border-line bg-surface border-y">
    <div class="page-container py-20 sm:py-24">
      <p class="eyebrow">How it works</p>
      <h2 class="section-heading mt-4 max-w-2xl">Three steps to all your course files</h2>

      <ol class="mt-12 grid gap-x-8 gap-y-10 lg:grid-cols-3">
        <li
          v-for="(step, index) in STEPS"
          :key="step.title"
          class="grid items-center gap-x-8 sm:grid-cols-[15rem_minmax(0,1fr)] lg:block"
        >
          <div class="step-visual" aria-hidden="true">
            <template v-if="index === 0">
              <span class="store-icon">
                <img :src="chromeIcon" alt="" width="28" height="28" />
              </span>
              <span class="store-icon">
                <img :src="firefoxIcon" alt="" width="28" height="28" />
              </span>
              <span class="chip">
                <AppIcon name="plus" class="text-accent size-4" />
                Add
              </span>
            </template>
            <template v-else-if="index === 1">
              <span class="chip chip--url">
                <AppIcon name="shield" class="size-4 shrink-0" />
                <span class="truncate">moodle.your-university.edu</span>
              </span>
            </template>
            <template v-else>
              <span class="toolbar-icon toolbar-icon--idle"><BrandLogo /></span>
              <AppIcon name="arrow" class="text-muted size-5" />
              <span class="toolbar-icon toolbar-icon--active"><BrandLogo /></span>
            </template>
          </div>
          <div>
            <div class="mt-6 flex items-center gap-3 sm:mt-0 lg:mt-6">
              <span
                class="bg-brand font-display grid size-8 shrink-0 place-items-center text-base font-extrabold text-white"
              >
                {{ index + 1 }}
              </span>
              <h3 class="text-xl font-extrabold tracking-[-0.02em]">{{ step.title }}</h3>
            </div>
            <p class="text-muted mt-3">{{ step.text }}</p>
          </div>
        </li>
      </ol>
    </div>
  </section>
</template>

<script setup lang="ts">
import chromeIcon from "~/assets/images/chrome.webp"
import firefoxIcon from "~/assets/images/firefox.webp"

const STEPS = [
  {
    title: "Add the extension",
    text: "Install Moodle Buddy from the Chrome Web Store or Firefox Add-ons. It is free and needs no sign-up.",
  },
  {
    title: "Open your Moodle",
    text: "Log in as usual and open a course or your dashboard. The Moodle Buddy icon turns red on pages it supports.",
  },
  {
    title: "Click the icon",
    text: "Download everything, or only what is new since your last visit. That's it.",
  },
]
</script>

<style scoped>
.step-visual {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.9rem;
  height: 7.5rem;
  padding: 0 1.25rem;
  border: 1px solid var(--line);
  border-radius: 14px;
  background-image: radial-gradient(var(--line) 1px, transparent 1px);
  background-size: 14px 14px;
  background-color: var(--canvas);
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  max-width: 100%;
  padding: 0.6rem 1rem;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  box-shadow: 0 6px 16px -8px hsl(var(--shadow-color) / 0.3);
  font-family: var(--font-ui);
  font-size: 0.875rem;
  font-weight: 600;
}

.chip--url {
  color: var(--muted);
  font-weight: 400;
}

.store-icon,
.toolbar-icon {
  display: grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: 0 6px 16px -8px hsl(var(--shadow-color) / 0.3);
}

.store-icon {
  border-radius: 50%;
}

.store-icon + .store-icon {
  margin-left: -0.35rem;
}

.store-icon img,
.toolbar-icon svg {
  width: 1.6rem;
  height: 1.6rem;
}

.toolbar-icon--idle svg {
  filter: grayscale(1);
  opacity: 0.55;
}

.toolbar-icon--active {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}
</style>

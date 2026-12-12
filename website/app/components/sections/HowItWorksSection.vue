<template>
  <section class="border-line bg-surface border-y">
    <div class="page-container py-5 lg:py-6">
      <h2 class="sr-only">How it works</h2>
      <ol class="grid gap-x-6 gap-y-3 sm:grid-cols-3 xl:gap-x-8">
        <li v-for="(step, index) in STEPS" :key="step" class="flex items-center gap-3.5 xl:gap-4">
          <div class="visual" aria-hidden="true">
            <template v-if="index === 0">
              <span class="store-icon">
                <img :src="chromeIcon" alt="" width="20" height="20" />
              </span>
              <span class="store-icon">
                <img :src="firefoxIcon" alt="" width="20" height="20" />
              </span>
              <span class="plus"><AppIcon name="plus" /></span>
            </template>
            <span v-else-if="index === 1" class="url">
              <AppIcon name="shield" />
              <span>moodle.uni.edu</span>
            </span>
            <template v-else>
              <span class="toolbar-icon toolbar-icon--idle"><BrandLogo /></span>
              <AppIcon name="arrow" class="arrow" />
              <span class="toolbar-icon toolbar-icon--active"><BrandLogo /></span>
            </template>
          </div>
          <h3
            class="font-display flex items-center gap-2.5 text-[1.05rem] leading-tight font-extrabold"
          >
            <span class="number">{{ index + 1 }}</span>
            {{ step }}
          </h3>
        </li>
      </ol>
    </div>
  </section>
</template>

<script setup lang="ts">
import chromeIcon from "~/assets/images/chrome.webp"
import firefoxIcon from "~/assets/images/firefox.webp"

const STEPS = ["Add the extension", "Open your Moodle", "Click the icon"]
</script>

<style scoped>
/* A small tile with a dotted background that holds the illustration of a step. */
.visual {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  width: 7.25rem;
  height: 4rem;
  border: 1px solid var(--line);
  border-radius: 12px;
  background-color: var(--canvas);
  background-image: radial-gradient(var(--line) 1px, transparent 1px);
  background-size: 12px 12px;
}

.number {
  display: grid;
  flex: none;
  place-items: center;
  width: 1.35rem;
  height: 1.35rem;
  background: var(--color-brand);
  color: #fff;
  font-size: 0.8rem;
}

.store-icon,
.toolbar-icon,
.plus {
  display: grid;
  flex: none;
  place-items: center;
  width: 2.1rem;
  height: 2.1rem;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--surface);
  box-shadow: 0 5px 12px -7px hsl(var(--shadow-color) / 0.35);
}

.store-icon {
  border-radius: 50%;
}

.store-icon + .store-icon {
  margin-left: -0.75rem;
}

.store-icon img,
.toolbar-icon svg {
  width: 1.2rem;
  height: 1.2rem;
}

.plus {
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 50%;
  color: var(--accent);
}

.plus svg {
  width: 0.85rem;
  height: 0.85rem;
  stroke-width: 2.5;
}

.url {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.4rem 0.6rem 0.4rem 0.45rem;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  box-shadow: 0 5px 12px -7px hsl(var(--shadow-color) / 0.35);
  color: var(--muted);
  font-family: var(--font-ui);
  font-size: 0.625rem;
  line-height: 1;
  white-space: nowrap;
}

.url svg {
  flex: none;
  width: 0.8rem;
  height: 0.8rem;
}

.arrow {
  flex: none;
  width: 0.9rem;
  height: 0.9rem;
  color: var(--muted);
}

.toolbar-icon--idle svg {
  filter: grayscale(1);
  opacity: 0.55;
}

.toolbar-icon--active {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* Three steps next to each other need a narrower tile until the page is wide enough. */
@media (min-width: 64rem) and (max-width: 79.99rem) {
  .visual {
    width: 6.5rem;
  }

  .url svg {
    display: none;
  }

  .url {
    padding-left: 0.6rem;
  }
}

/* On phones and tablets the three titles are enough. */
@media (max-width: 63.99rem) {
  .visual {
    display: none;
  }
}
</style>

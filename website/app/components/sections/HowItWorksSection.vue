<template>
  <section id="how-it-works" class="border-line bg-surface border-y">
    <div ref="root" class="page-container layout py-16 sm:py-20">
      <div class="layout-head">
        <p class="eyebrow">How it works</p>
        <h2 class="section-heading mt-4">Up and running in a minute</h2>
      </div>

      <div class="layout-steps">
        <ol class="space-y-2">
          <li v-for="(step, index) in STEPS" :key="step.title">
            <button
              type="button"
              class="step"
              :aria-current="index === active ? 'step' : undefined"
              @click="select(index)"
            >
              <span class="step-number">{{ index + 1 }}</span>
              <span>
                <span class="step-title">{{ step.title }}</span>
                <span class="step-text">{{ step.text }}</span>
              </span>
              <span
                v-if="playing && index === active"
                class="step-progress"
                aria-hidden="true"
                @animationend="next"
              />
            </button>
          </li>
        </ol>
      </div>

      <div class="stage" role="img" :aria-label="STEPS[active]!.label">
        <MockBrowserFrame
          :page="active === 0 ? 'blank' : 'course'"
          :icon="active === 0 ? 'idle' : 'active'"
          :pulse="active === 1"
          :hint="STEPS[active]!.hint"
          :popup="active === 2"
        >
          <MockPopupCourse :view="downloading ? 'downloading' : 'simple'" />
        </MockBrowserFrame>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
const STEPS = [
  {
    title: "Add Moodle Buddy to your browser",
    text: "Free for Chrome and Firefox. No account and no setup needed.",
    hint: "Moodle Buddy was added",
    label: "A browser with the Moodle Buddy icon newly added to its toolbar.",
  },
  {
    title: "Open a Moodle course or your dashboard",
    text: "Log in as usual. The Moodle Buddy icon turns red on every page it can work with.",
    hint: "Ready on this page",
    label: "A Moodle course page. The Moodle Buddy icon in the toolbar has turned red.",
  },
  {
    title: "Click the icon and download",
    text: "Take everything at once, or only what is new since your last visit.",
    hint: undefined,
    label: "The Moodle Buddy popup is open on the course page and downloads the files.",
  },
]

/** How long the popup is shown before the download starts. */
const DOWNLOAD_DELAY_MS = 1700

const root = ref<HTMLElement>()
const active = ref(0)
// The steps play on their own while the section is on screen, until the visitor picks one.
const playing = ref(false)
const downloading = ref(false)

let stopped = false
let downloadTimer: number | undefined

function next() {
  active.value = (active.value + 1) % STEPS.length
}

function select(index: number) {
  stopped = true
  playing.value = false
  active.value = index
}

watch(active, (step) => {
  window.clearTimeout(downloadTimer)
  downloading.value = false
  if (step === 2) {
    downloadTimer = window.setTimeout(() => (downloading.value = true), DOWNLOAD_DELAY_MS)
  }
})

let observer: IntersectionObserver | undefined

onMounted(() => {
  // The steps advance when the animation of the progress bar ends, which never happens the
  // intended way with reduced motion.
  if (!root.value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

  observer = new IntersectionObserver(
    ([entry]) => {
      playing.value = !stopped && Boolean(entry?.isIntersecting)
    },
    { threshold: 0.35 }
  )
  observer.observe(root.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  window.clearTimeout(downloadTimer)
})
</script>

<style scoped>
/* On small screens the browser comes before the steps, so both are in view while they play. */
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: "head" "stage" "steps";
  gap: 2rem 3.5rem;
}

.layout-head {
  grid-area: head;
}

.layout-steps {
  grid-area: steps;
}

.stage {
  grid-area: stage;
}

@media (min-width: 64rem) {
  .layout {
    grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
    grid-template-areas: "head stage" "steps stage";
    grid-template-rows: auto auto;
    align-content: center;
  }

  .stage {
    align-self: center;
  }
}

.step {
  position: relative;
  display: grid;
  grid-template-columns: 2.25rem minmax(0, 1fr);
  gap: 1rem;
  width: 100%;
  padding: 1rem 1.1rem 1.15rem;
  overflow: hidden;
  border: 1px solid transparent;
  border-radius: 14px;
  text-align: left;
  cursor: pointer;
  transition:
    background-color 0.2s,
    border-color 0.2s;
}

.step:hover {
  background: var(--canvas);
}

.step[aria-current] {
  border-color: var(--line);
  background: var(--canvas);
}

.step-number {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border: 1.5px solid var(--line);
  color: var(--muted);
  font-family: var(--font-display);
  font-size: 1.05rem;
  font-weight: 800;
  transition:
    background-color 0.2s,
    border-color 0.2s,
    color 0.2s;
}

.step[aria-current] .step-number {
  border-color: var(--color-brand);
  background: var(--color-brand);
  color: #fff;
}

.step-title {
  display: block;
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 800;
  line-height: 1.25;
  letter-spacing: -0.02em;
}

.step-text {
  display: block;
  margin-top: 0.3rem;
  color: var(--muted);
  font-size: 1rem;
  line-height: 1.5;
}

/* Fills while a step is shown. The next step starts when it is full. */
.step-progress {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 3px;
  background: var(--color-brand);
  transform-origin: left;
  animation: fill 4.5s linear both;
}

.step:hover .step-progress,
.step:focus-visible .step-progress {
  animation-play-state: paused;
}

@keyframes fill {
  from {
    transform: scaleX(0);
  }
}

.stage {
  padding: 1.25rem;
  border: 1px solid var(--line);
  border-radius: 18px;
  background-color: var(--canvas);
  background-image: radial-gradient(var(--line) 1px, transparent 1px);
  background-size: 16px 16px;
  --mock-size: 12px;
}

/* The progress bar of the popup fills up when the download starts. */
.stage :deep(.mb-progress-track > span) {
  animation: download 1.4s ease-out both;
}

@keyframes download {
  from {
    width: 6%;
  }
}

@media (min-width: 26rem) {
  .stage {
    --mock-size: 13px;
  }
}

@media (min-width: 64rem) {
  .stage {
    padding: 2rem;
    --mock-size: 12px;
  }
}

@media (min-width: 80rem) {
  .stage {
    --mock-size: 13px;
  }
}
</style>

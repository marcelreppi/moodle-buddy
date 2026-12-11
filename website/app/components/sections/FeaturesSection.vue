<template>
  <section id="about">
    <div class="page-container py-20 sm:py-28">
      <p class="eyebrow">Features</p>
      <h2 class="section-heading mt-4 max-w-2xl">Less clicking, nothing missed</h2>
      <p class="text-muted mt-5 max-w-2xl text-lg">
        Moodle Buddy does two things well: it downloads your course material in bulk and it keeps
        track of what your lecturers add.
      </p>

      <div class="mt-12 grid gap-5 md:grid-cols-6">
        <FeatureCard
          class="md:col-span-6"
          wide
          icon="download"
          title="Download a whole course at once"
        >
          <template #text>
            Every file and folder of a course, saved with one click instead of one by one. Moodle
            Buddy shows the progress while your browser does the downloading.
          </template>
          <template #extra>
            <ul class="mt-6 space-y-2.5 text-base font-medium">
              <li v-for="extra in DOWNLOAD_EXTRAS" :key="extra" class="flex items-start gap-3">
                <AppIcon name="check" class="text-accent mt-1 size-[1.1rem] shrink-0" />
                {{ extra }}
              </li>
            </ul>
          </template>
          <MockPopupCourse view="downloading" />
        </FeatureCard>

        <FeatureCard class="md:col-span-3" icon="sparkle" title="See what is new">
          <template #text>
            Moodle Buddy remembers what was in a course on your last visit and points out new files
            and activities. Download only the new ones if you like.
          </template>
          <MockPopupCourse only-new excerpt />
        </FeatureCard>

        <FeatureCard class="md:col-span-3" icon="grid" title="All courses from your dashboard">
          <template #text>
            Open Moodle Buddy on your Moodle dashboard to see the updates of all your courses, and
            download new files without opening each course.
          </template>
          <MockPopupDashboard />
        </FeatureCard>

        <FeatureCard
          class="md:col-span-3 lg:col-span-2"
          icon="bell"
          title="Checks in the background"
        >
          <template #text>
            While you are logged in, Moodle Buddy can scan your courses in the background and show
            the number of updates on its icon.
          </template>
          <div
            class="toolbar"
            role="img"
            aria-label="The Moodle Buddy toolbar icon with a badge showing 3 updates."
          >
            <span class="toolbar-url" />
            <span class="toolbar-button">
              <BrandLogo />
              <span class="toolbar-badge">3</span>
            </span>
            <span class="toolbar-dots">
              <i />
              <i />
              <i />
            </span>
          </div>
        </FeatureCard>

        <FeatureCard
          class="md:col-span-3 lg:col-span-2"
          icon="filter"
          title="Take only what you need"
        >
          <template #text>
            Choose files, folders or both. Or switch to the detailed view, search the list and tick
            exactly the files you want.
          </template>
          <MockPopupCourse view="detailed" excerpt />
        </FeatureCard>

        <FeatureCard
          class="md:col-span-6 lg:col-span-2"
          icon="pencil"
          title="File names that make sense"
        >
          <template #text>
            Add the course, section or a running number to file names, and sort downloads into
            folders per course and section.
          </template>
          <div
            class="tree"
            role="img"
            aria-label="Example of downloaded files, sorted into a course folder and numbered section folders, with numbered file names."
          >
            <div aria-hidden="true">
              <div
                v-for="row in TREE"
                :key="row.name"
                class="tree-row"
                :style="{ '--depth': row.depth }"
              >
                <svg viewBox="0 0 24 24" :class="{ 'tree-file': !row.folder }">
                  <path
                    v-if="row.folder"
                    d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.3l2 2.5h8.7A1.5 1.5 0 0 1 21 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"
                  />
                  <path v-else d="M6 3h8l4 4v14H6z" />
                </svg>
                <span>
                  <b v-if="row.prefix">{{ row.prefix }}</b>
                  {{ row.name }}
                </span>
              </div>
            </div>
          </div>
        </FeatureCard>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
// Folder and file names as the extension builds them with the section folder structure and the
// index options switched on.
const DOWNLOAD_EXTRAS = [
  "All videos of a Moodle video page with one click",
  "Moodle folders as ZIP files",
  "Embedded videos, audio and images if you want them",
]

const TREE = [
  { depth: 0, folder: true, name: "Linear Algebra I" },
  { depth: 1, folder: true, prefix: "01_", name: "Week 1" },
  { depth: 2, prefix: "001_", name: "Lecture 01 Vectors.pdf" },
  { depth: 2, prefix: "002_", name: "Exercise sheet 01.pdf" },
  { depth: 1, folder: true, prefix: "02_", name: "Week 2" },
  { depth: 2, prefix: "003_", name: "Lecture 02 Matrices.pdf" },
  { depth: 2, prefix: "004_", name: "Exercise sheet 02.pdf" },
]
</script>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  align-self: center;
  gap: 0.75rem;
  width: 100%;
  max-width: 19rem;
  margin-bottom: 1.5rem;
  padding: 0.75rem 0.9rem;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: 0 18px 40px -18px hsl(var(--shadow-color) / 0.35);
}

.toolbar-url {
  flex: 1;
  height: 2rem;
  border-radius: 1rem;
  background: var(--sunken);
}

.toolbar-button {
  position: relative;
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 10px;
  background: var(--sunken);
}

.toolbar-button svg {
  width: 1.6rem;
  height: 1.6rem;
}

/* Browsers draw the badge of an extension over the lower right corner of its icon. */
.toolbar-badge {
  position: absolute;
  right: 0.1rem;
  bottom: 0.1rem;
  min-width: 1.15rem;
  padding: 0 0.25rem;
  border-radius: 4px;
  background: #555;
  color: #fff;
  font-family: var(--font-ui);
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.15rem;
  text-align: center;
}

.toolbar-dots {
  display: grid;
  gap: 3px;
  padding: 0 0.3rem;
}

.toolbar-dots i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--muted);
}

.tree {
  align-self: stretch;
  width: 100%;
  max-width: 21rem;
  padding: 1rem 1.1rem 2rem;
  border: 1px solid var(--line);
  border-bottom: 0;
  border-radius: 12px 12px 0 0;
  background: var(--surface);
  box-shadow: 0 18px 40px -18px hsl(var(--shadow-color) / 0.35);
  font-family: var(--font-ui);
  font-size: 0.8125rem;
  line-height: 1.3;
}

.tree-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.28rem 0 0.28rem calc(var(--depth) * 1.15rem);
  white-space: nowrap;
}

.tree-row svg {
  flex: none;
  width: 1rem;
  height: 1rem;
  fill: color-mix(in srgb, #e2a100 28%, transparent);
  stroke: #c98a00;
  stroke-width: 1.6;
  stroke-linejoin: round;
}

.tree-row svg.tree-file {
  fill: color-mix(in srgb, var(--accent) 16%, transparent);
  stroke: var(--accent);
}

.tree-row span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.tree-row b {
  color: var(--accent);
  font-weight: 700;
}
</style>

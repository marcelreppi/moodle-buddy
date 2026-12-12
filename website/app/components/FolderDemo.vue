<template>
  <div class="demo">
    <div class="demo-options">
      <p class="demo-title">
        <span>Try it</span>
        Choose how your downloads are sorted
      </p>

      <div class="demo-group" role="group" aria-labelledby="demo-folders">
        <span id="demo-folders" class="demo-label">Folders</span>
        <div class="demo-chips">
          <label v-for="option in STRUCTURES" :key="option.value" class="chip">
            <input v-model="structure" type="radio" name="folder-structure" :value="option.value" />
            <span>{{ option.label }}</span>
          </label>
          <label class="chip">
            <input v-model="moodleFolder" type="checkbox" />
            <span>In a “Moodle” folder</span>
          </label>
        </div>
      </div>

      <button
        class="text-accent mt-3 font-semibold md:hidden"
        :aria-expanded="advanced"
        aria-controls="names"
        @click="advanced = !advanced"
      >
        {{ advanced ? "Hide naming options" : "Show naming options" }}
      </button>
      <div
        id="names"
        class="demo-group"
        :class="{ collapsed: !advanced }"
        role="group"
        aria-labelledby="demo-names"
      >
        <span id="demo-names" class="demo-label">Names</span>
        <div class="demo-chips">
          <label class="chip">
            <input v-model="fileNumbers" type="checkbox" />
            <span>Number files</span>
          </label>
          <label class="chip" :data-disabled="structure === 'section' ? undefined : ''">
            <input v-model="sectionNumbers" type="checkbox" :disabled="structure !== 'section'" />
            <span>Number sections</span>
          </label>
          <label class="chip">
            <input v-model="courseShortcut" type="checkbox" />
            <span>Add course shortcut</span>
          </label>
        </div>
      </div>
    </div>

    <ul class="demo-tree" aria-label="The downloaded files with these options" aria-live="polite">
      <li v-for="row in rows" :key="row.key" :style="{ '--depth': row.depth }">
        <svg viewBox="0 0 24 24" :class="{ file: !row.folder }" aria-hidden="true">
          <path
            v-if="row.folder"
            d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.3l2 2.5h8.7A1.5 1.5 0 0 1 21 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"
          />
          <path v-else d="M6 3h8l4 4v14H6z" />
        </svg>
        <!-- prettier-ignore -->
        <span><b v-if="row.prefix">{{ row.prefix }}</b>{{ row.name }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
// A small model of the extension's download options. The names are built the same way as in
// the extension (extension/src/background-scripts/downloader.ts), so keep them in step.
type Structure = "course" | "section" | "none"

interface Row {
  key: string
  depth: number
  name: string
  prefix?: string
  folder?: boolean
}

const STRUCTURES: { value: Structure; label: string }[] = [
  { value: "course", label: "Per course" },
  { value: "section", label: "Course and section" },
  { value: "none", label: "None" },
]

const COURSE = { name: "Linear Algebra I", shortcut: "LA1" }

const SECTIONS = [
  { name: "Week 1", files: ["Lecture 01 Vectors.pdf", "Exercise sheet 01.pdf"] },
  { name: "Week 2", files: ["Lecture 02 Matrices.pdf", "Exercise sheet 02.pdf"] },
]

const advanced = ref(false)
const structure = ref<Structure>("section")
const sectionNumbers = ref(true)
const fileNumbers = ref(true)
const courseShortcut = ref(false)
const moodleFolder = ref(false)

function pad(number: number, length: number): string {
  return String(number).padStart(length, "0")
}

const rows = computed(() => {
  const result: Row[] = [{ key: "downloads", depth: 0, name: "Downloads", folder: true }]
  let depth = 1

  if (moodleFolder.value) {
    result.push({ key: "moodle", depth: depth++, name: "Moodle", folder: true })
  }
  if (structure.value !== "none") {
    result.push({ key: "course", depth: depth++, name: COURSE.name, folder: true })
  }

  let fileIndex = 0
  SECTIONS.forEach((section, sectionIndex) => {
    let fileDepth = depth
    if (structure.value === "section") {
      result.push({
        key: section.name,
        depth,
        name: section.name,
        prefix: sectionNumbers.value ? `${pad(sectionIndex + 1, 2)}_` : undefined,
        folder: true,
      })
      fileDepth = depth + 1
    }

    for (const file of section.files) {
      fileIndex++
      const prefix = [
        courseShortcut.value && `${COURSE.shortcut}_`,
        fileNumbers.value && `${pad(fileIndex, 3)}_`,
      ]
        .filter(Boolean)
        .join("")
      result.push({ key: file, depth: fileDepth, name: file, prefix: prefix || undefined })
    }
  })

  return result
})
</script>

<style scoped>
.demo {
  width: 100%;
  max-width: 31rem;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: 0 18px 40px -18px hsl(var(--shadow-color) / 0.35);
  font-size: 0.8125rem;
  line-height: 1.3;
}

.demo-options {
  padding: 1rem 1.1rem 1.1rem;
  border-bottom: 1px solid var(--line);
}

.demo-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  font-family: var(--font-display);
  font-size: 0.9375rem;
  font-weight: 800;
}

.demo-title span {
  padding: 0.2rem 0.5rem;
  border-radius: 999px;
  background: var(--color-brand);
  color: #fff;
  font-size: 0.6875rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.demo-group {
  display: grid;
  grid-template-columns: 3.4rem minmax(0, 1fr);
  margin-top: 0.85rem;
}

.demo-label {
  padding-top: 0.45rem;
  color: var(--muted);
  font-weight: 600;
}

.demo-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.chip {
  position: relative;
  cursor: pointer;
}

.chip input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: inherit;
}

.chip span {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.38rem 0.7rem;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--canvas);
  font-weight: 600;
  transition:
    border-color 0.15s,
    background-color 0.15s,
    color 0.15s;
}

/* A small box or dot in front of the label that fills when the option is on. */
.chip span::before {
  content: "";
  flex: none;
  width: 0.7rem;
  height: 0.7rem;
  border: 1.5px solid var(--muted);
  border-radius: 3px;
}

.chip input[type="radio"] + span::before {
  border-radius: 50%;
}

.chip:hover span {
  border-color: color-mix(in srgb, var(--ink) 40%, transparent);
}

.chip input:checked + span {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--accent);
}

.chip input:checked + span::before {
  border-color: var(--accent);
  background: var(--accent);
  box-shadow: inset 0 0 0 2px var(--surface);
}

.chip input:focus-visible + span {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.chip[data-disabled] {
  cursor: default;
  opacity: 0.45;
}

.chip[data-disabled]:hover span {
  border-color: var(--line);
}

/* On narrow screens the label moves above its options. */
@media (max-width: 30rem) {
  .demo-group {
    grid-template-columns: minmax(0, 1fr);
  }

  .demo-label {
    padding: 0 0 0.4rem;
  }

  .demo-options {
    padding-inline: 0.9rem;
  }

  .chip span {
    padding-inline: 0.55rem;
  }
}

.demo-tree {
  /* Room for the longest list, so the card does not change its height. */
  min-height: 14rem;
  padding: 0.85rem 1.1rem 1rem;
  background: var(--surface);
  font-family: var(--font-ui);
}

.demo-tree li {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.18rem 0 0.18rem calc(var(--depth) * 1.1rem);
  white-space: nowrap;
}

.demo-tree svg {
  flex: none;
  width: 1rem;
  height: 1rem;
  fill: color-mix(in srgb, #e2a100 28%, transparent);
  stroke: #c98a00;
  stroke-width: 1.6;
  stroke-linejoin: round;
}

.demo-tree svg.file {
  fill: color-mix(in srgb, var(--accent) 16%, transparent);
  stroke: var(--accent);
}

.demo-tree li span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.demo-tree b {
  color: var(--accent);
  font-weight: 700;
}
@media (max-width: 47.99rem) {
  .collapsed {
    display: none;
  }
  .demo-tree {
    min-height: 0;
  }
  .demo {
    margin: auto;
  }
}
</style>

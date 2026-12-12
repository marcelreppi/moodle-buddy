<template>
  <div
    class="options"
    role="img"
    aria-label="A part of the options of Moodle Buddy: the Moodle URL, custom name detection, background scanning and file detection."
  >
    <div aria-hidden="true">
      <div class="options-title">
        <BrandLogo />
        Moodle Buddy Options
      </div>

      <div v-for="section in SECTIONS" :key="section.title" class="options-section">
        <div class="options-heading">{{ section.title }}</div>
        <div v-for="option in section.options" :key="option.label" class="option">
          <template v-if="'checked' in option">
            <span class="box" :data-checked="option.checked ? '' : undefined" />
            <span>{{ option.label }}</span>
          </template>
          <template v-else>
            <span class="option-label" :data-short="option.short ? '' : undefined">
              {{ option.label }}
            </span>
            <span class="field" :data-short="option.short ? '' : undefined">
              {{ option.value }}
            </span>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
type Option =
  | { label: string; checked: boolean }
  | { label: string; value: string; short?: boolean }

// Labels as on the options page of the extension (extension/src/pages/options), with the
// default values and example selectors.
const SECTIONS: { title: string; options: Option[] }[] = [
  {
    title: "Your personal Moodle URL",
    options: [
      { label: "URL", value: "https://moodle.your-university.edu/my" },
      { label: "Automatically detect Moodle URL", checked: true },
    ],
  },
  {
    title: "Custom name detection",
    options: [
      { label: "Course name", value: ".page-header-headings" },
      { label: "Section name", value: ".sectionname" },
    ],
  },
  {
    title: "Background Scanning",
    options: [
      { label: "Enable background scanning", checked: true },
      { label: "Scan interval (minutes)", value: "30", short: true },
    ],
  },
  {
    title: "File detection options",
    options: [
      { label: "Include embedded videos", checked: true },
      { label: "Include embedded audios", checked: true },
      { label: "Include embedded images", checked: false },
      { label: "Detect updates for previously scanned files", checked: false },
    ],
  },
]
</script>

<style scoped>
/* A part of the options page. The lower end fades out: there are more options than shown. */
.options {
  width: 100%;
  max-width: 31rem;
  max-height: 25.5rem;
  overflow: hidden;
  padding: 1.1rem 1.25rem 0;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: 0 18px 40px -18px hsl(var(--shadow-color) / 0.35);
  font-family: var(--font-ui);
  font-size: 0.8125rem;
  line-height: 1.3;
  -webkit-mask-image: linear-gradient(#000 78%, transparent);
  mask-image: linear-gradient(#000 78%, transparent);
}

.options-title {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding-bottom: 0.2rem;
  font-size: 0.9375rem;
  font-weight: 700;
}

.options-title svg {
  width: 1.1rem;
  height: 1.1rem;
}

.options-section {
  margin-top: 0.95rem;
}

.options-heading {
  margin-bottom: 0.35rem;
  color: var(--accent);
  font-weight: 700;
}

.option {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.22rem 0;
}

.option-label {
  flex: none;
  width: 6.5em;
  color: var(--muted);
}

.option-label[data-short] {
  width: auto;
}

@media (min-width: 26rem) {
  .option-label {
    width: 9.5em;
  }
}

.box {
  flex: none;
  width: 0.85rem;
  height: 0.85rem;
  border: 1.5px solid var(--muted);
  border-radius: 3px;
}

.box[data-checked] {
  border-color: #2563eb;
  background: #2563eb
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23fff' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5 10 17.5 19 7'/%3E%3C/svg%3E")
    center / 85% no-repeat;
}

.field {
  flex: 1;
  min-width: 0;
  padding: 0.3rem 0.55rem;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--canvas);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.75rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.field[data-short] {
  flex: none;
  width: 3.5rem;
}
</style>

<template>
  <div class="frame" :data-popup="popup ? '' : undefined">
    <div class="tabs" aria-hidden="true">
      <span class="lights">
        <i />
        <i />
        <i />
      </span>
      <span class="tab">
        <i :data-blank="page === 'blank' ? '' : undefined" />
        <span>{{ page === "blank" ? "New Tab" : "Course: Linear Algebra I" }}</span>
      </span>
    </div>
    <div class="bar" aria-hidden="true">
      <svg class="nav" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" /></svg>
      <svg class="nav nav-muted" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg>
      <span class="url">
        <template v-if="page === 'blank'">
          <span>Search or enter address</span>
        </template>
        <template v-else>
          <svg viewBox="0 0 24 24">
            <path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z" />
          </svg>
          <span>moodle.your-university.edu/course/view.php</span>
        </template>
      </span>
      <span class="extension" :data-icon="icon" :data-pulse="pulse ? '' : undefined">
        <BrandLogo />
        <Transition name="hint">
          <span v-if="hint" :key="hint" class="hint">{{ hint }}</span>
        </Transition>
      </span>
    </div>
    <div class="view">
      <div class="page" aria-hidden="true">
        <div v-if="page === 'blank'" class="blank">
          <span class="blank-search" />
          <span class="blank-tiles">
            <i v-for="n in 4" :key="n" />
          </span>
        </div>
        <template v-else>
          <div class="crumbs">Dashboard / My courses / LA1</div>
          <div class="course">Linear Algebra I</div>
          <div v-for="section in SECTIONS" :key="section.name" class="section">
            <div class="section-name">{{ section.name }}</div>
            <div v-for="item in section.items" :key="item.name" class="item">
              <svg v-if="item.folder" viewBox="0 0 24 24" class="item-icon item-icon--folder">
                <path
                  d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.3l2 2.5h8.7A1.5 1.5 0 0 1 21 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"
                />
              </svg>
              <svg v-else viewBox="0 0 24 24" class="item-icon">
                <path d="M6 3h8l4 4v14H6z" />
              </svg>
              <span>{{ item.name }}</span>
            </div>
          </div>
        </template>
      </div>
      <div class="popup">
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    /** What the tab shows: the Moodle course or an empty new tab. */
    page?: "course" | "blank"
    /** The toolbar icon of the extension: red on pages it supports, grey elsewhere. */
    icon?: "active" | "idle"
    /** Draws attention to the toolbar icon. */
    pulse?: boolean
    /** A short note below the toolbar icon. */
    hint?: string
    /** Whether the popup is open. It keeps its place when closed, so the frame keeps its size. */
    popup?: boolean
  }>(),
  { page: "course", icon: "active", pulse: false, hint: undefined, popup: true }
)

// Matches the numbers in the popup replica: 6 files and 1 folder.
const SECTIONS = [
  {
    name: "Week 1",
    items: [{ name: "Lecture 01 Vectors" }, { name: "Exercise sheet 01" }],
  },
  {
    name: "Week 2",
    items: [
      { name: "Lecture 02 Matrices" },
      { name: "Exercise sheet 02" },
      { name: "Past exams", folder: true },
    ],
  },
  {
    name: "Week 3",
    items: [{ name: "Lecture 03 Determinants" }, { name: "Formula sheet" }],
  },
]
</script>

<style scoped>
.frame {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  box-shadow:
    0 1px 2px hsl(var(--shadow-color) / 0.06),
    0 24px 48px -12px hsl(var(--shadow-color) / 0.28);
  font-family: var(--font-ui);
  line-height: 1.4;
  text-align: left;
  user-select: none;
}

.tabs {
  display: flex;
  align-items: flex-end;
  gap: 14px;
  height: 36px;
  padding: 0 12px;
  background: var(--sunken);
}

.lights {
  display: flex;
  gap: 6px;
  align-self: center;
}

.lights i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--line);
}

.tab {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  height: 28px;
  padding: 0 12px;
  border-radius: 8px 8px 0 0;
  background: var(--surface);
  color: var(--ink);
  font-size: 11.5px;
}

.tab span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tab i {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 3px;
  background: #f98012;
}

.tab i[data-blank] {
  border-radius: 50%;
  background: var(--line);
}

.bar {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 10px;
  border-bottom: 1px solid var(--line);
}

.bar svg {
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.nav {
  width: 15px;
  height: 15px;
  color: var(--muted);
}

.nav-muted {
  opacity: 0.4;
}

.url {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 7px;
  min-width: 0;
  height: 26px;
  padding: 0 11px;
  border-radius: 13px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 11.5px;
}

.url svg {
  width: 11px;
  height: 11px;
}

.url span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The toolbar button of the extension, shown pressed because its popup is open. */
.extension {
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-right: 14px;
  border-radius: 7px;
  background: var(--sunken);
  box-shadow: 0 0 0 1px var(--line);
}

.extension svg {
  width: 16px;
  height: 16px;
  transition:
    filter 0.3s,
    opacity 0.3s;
}

/* The grey icon the extension shows on pages it does not support. */
.extension[data-icon="idle"] svg {
  filter: grayscale(1);
  opacity: 0.55;
}

.extension[data-pulse] {
  animation: pulse 1.6s ease-out infinite;
}

@keyframes pulse {
  from {
    box-shadow:
      0 0 0 1px var(--accent),
      0 0 0 1px color-mix(in srgb, var(--accent) 55%, transparent);
  }
  to {
    box-shadow:
      0 0 0 1px var(--accent),
      0 0 0 10px transparent;
  }
}

.hint {
  position: absolute;
  top: calc(100% + 9px);
  right: -6px;
  z-index: 2;
  padding: 6px 10px;
  border-radius: 7px;
  background: var(--ink);
  color: var(--canvas);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
}

.hint::before {
  content: "";
  position: absolute;
  top: -4px;
  right: 15px;
  width: 9px;
  height: 9px;
  background: inherit;
  transform: rotate(45deg);
}

.hint-enter-active {
  transition:
    opacity 0.25s 0.15s,
    transform 0.25s 0.15s;
}

.hint-enter-from {
  opacity: 0;
  transform: translateY(-4px);
}

.view {
  position: relative;
  padding: 6px 10px 14px;
}

.page {
  position: absolute;
  inset: 0;
  overflow: hidden;
  padding: 16px 18px;
  color: var(--ink);
}

/* On small screens the popup covers the page anyway. */
@media (max-width: 40rem) {
  .frame[data-popup] .page {
    display: none;
  }
}

/* An empty new tab: a search field and a few shortcuts. */
.blank {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 22px;
  padding-top: 13%;
}

.blank-search {
  width: min(70%, 300px);
  height: 30px;
  border-radius: 15px;
  background: var(--sunken);
}

.blank-tiles {
  display: flex;
  gap: 16px;
}

.blank-tiles i {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: var(--sunken);
}

.crumbs {
  color: var(--muted);
  font-size: 10.5px;
}

.course {
  margin: 5px 0 12px;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.section {
  margin-bottom: 10px;
  padding: 9px 12px 7px;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.section-name {
  margin-bottom: 5px;
  font-size: 12px;
  font-weight: 650;
}

.item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3.5px 0;
  color: #2563eb;
  font-size: 11.5px;
  white-space: nowrap;
}

@media (prefers-color-scheme: dark) {
  .item {
    color: #8ab4f8;
  }
}

.item-icon {
  flex: none;
  width: 14px;
  height: 14px;
  fill: color-mix(in srgb, var(--accent) 18%, transparent);
  stroke: var(--accent);
  stroke-width: 1.6;
  stroke-linejoin: round;
}

.item-icon--folder {
  fill: color-mix(in srgb, #e2a100 28%, transparent);
  stroke: #c98a00;
}

.popup {
  position: relative;
  width: fit-content;
  max-width: 100%;
  margin-left: auto;
  overflow: hidden;
  transform-origin: top right;
  transition:
    opacity 0.2s,
    transform 0.2s,
    visibility 0.2s;
  border: 1px solid rgb(0 0 0 / 0.14);
  border-radius: 8px;
  box-shadow:
    0 2px 6px rgb(0 0 0 / 0.1),
    0 18px 40px -8px rgb(0 0 0 / 0.35);
}

.frame:not([data-popup]) .popup {
  visibility: hidden;
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
}
</style>

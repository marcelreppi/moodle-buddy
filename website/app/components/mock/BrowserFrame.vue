<template>
  <div class="frame">
    <div class="tabs" aria-hidden="true">
      <span class="lights">
        <i />
        <i />
        <i />
      </span>
      <span class="tab">
        <i />
        <span>Course: Marine Biology 101</span>
      </span>
    </div>
    <div class="bar" aria-hidden="true">
      <svg class="nav" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" /></svg>
      <svg class="nav nav-muted" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg>
      <span class="url">
        <svg viewBox="0 0 24 24">
          <path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z" />
        </svg>
        <span>moodle.your-university.edu/course/view.php</span>
      </span>
      <span class="extension"><BrandLogo /></span>
    </div>
    <div class="view">
      <div class="page" aria-hidden="true">
        <div class="crumbs">Dashboard / My courses / BIO101</div>
        <div class="course">Marine Biology 101</div>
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
      </div>
      <div class="popup">
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// Matches the numbers in the popup replica: 7 files and 1 folder.
const SECTIONS = [
  {
    name: "Week 1",
    items: [{ name: "Lecture 1 slides" }, { name: "Plankton diagram" }],
  },
  {
    name: "Week 2",
    items: [
      { name: "Lecture 2 slides" },
      { name: "Tide table" },
      { name: "Reading pack", folder: true },
    ],
  },
  {
    name: "Week 3",
    items: [{ name: "Field guide" }, { name: "Reef dive" }],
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
  .page {
    display: none;
  }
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
  color: var(--muted);
  font-size: 11.5px;
  white-space: nowrap;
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
  border: 1px solid rgb(0 0 0 / 0.14);
  border-radius: 8px;
  box-shadow:
    0 2px 6px rgb(0 0 0 / 0.1),
    0 18px 40px -8px rgb(0 0 0 / 0.35);
}
@media (max-width: 63.99rem) {
  .frame,
  .view {
    display: contents;
  }
  .tabs,
  .bar,
  .page {
    display: none;
  }
}
</style>

<template>
  <MockPopupShell :label="LABELS[view]" :excerpt="excerpt">
    <div class="mb-body">
      <div v-if="!excerpt" class="mb-count">
        There are
        <b>7 resources</b>
        available for download
      </div>

      <div v-if="view !== 'detailed'" class="mb-new">
        <div>
          Since last visit
          <b>
            1
            <u>new</u>
            resource
          </b>
          was added
        </div>
        <span class="mb-check">
          <span class="mb-box" :data-checked="onlyNew ? '' : undefined" />
          Download only new resources
        </span>
        <div class="mb-links">
          <span>Show details</span>
          <span>Mark as seen</span>
        </div>
      </div>

      <div class="mb-tabs">
        <span :data-active="view === 'detailed' ? undefined : ''">Simple</span>
        <span :data-active="view === 'detailed' ? '' : undefined">Detailed</span>
      </div>

      <div v-if="view === 'detailed'" class="mb-detailed">
        <div class="mb-search">Search...</div>
        <div class="mb-list">
          <div class="mb-row" data-category>
            <span>All</span>
            <span class="mb-box" />
          </div>
          <div class="mb-row" data-category>
            <span>Files</span>
            <span class="mb-box" />
          </div>
          <div
            v-for="file in FILES"
            :key="file.name"
            class="mb-row"
            :data-hover="file.hover ? '' : undefined"
          >
            <span>{{ file.name }}</span>
            <MockPopupIcon name="open" />
            <span class="mb-box" :data-checked="file.checked ? '' : undefined" />
          </div>
          <div class="mb-row" data-category>
            <span>Folders</span>
            <span class="mb-box" />
          </div>
          <div class="mb-row">
            <span>Past exams</span>
            <MockPopupIcon name="open" />
            <span class="mb-box" />
          </div>
        </div>
      </div>
      <template v-else>
        <span class="mb-check">
          <span class="mb-box" data-checked />
          {{ onlyNew ? 1 : 6 }} file(s) (PDF, etc.)
        </span>
        <span class="mb-check">
          <span class="mb-box" :data-checked="onlyNew ? undefined : ''" />
          {{ onlyNew ? 0 : 1 }} folder(s)
        </span>
        <span class="mb-sublink">Show details on selected resources</span>
      </template>

      <div v-if="view === 'downloading'" class="mb-progress">
        <div class="mb-progress-head">
          <span>Downloading... 4/7</span>
          <span>Cancel</span>
        </div>
        <div class="mb-progress-track"><span /></div>
      </div>
      <span v-else class="mb-btn">Download</span>
    </div>
  </MockPopupShell>
</template>

<script setup lang="ts">
type View = "simple" | "detailed" | "downloading"

withDefaults(
  defineProps<{
    view?: View
    /** Ticks "Download only new resources". */
    onlyNew?: boolean
    /** Leaves out the title and the resource count, to show only a part of the popup. */
    excerpt?: boolean
  }>(),
  { view: "simple", onlyNew: false, excerpt: false }
)

const LABELS: Record<View, string> = {
  simple:
    "Moodle Buddy popup on a course page: 7 resources are available for download, 1 new resource was added since the last visit, with a Download button.",
  detailed:
    "Moodle Buddy popup in the detailed view: a searchable list of the course's files and folders with a checkbox for each one.",
  downloading:
    "Moodle Buddy popup while downloading: a progress bar shows that 4 of 7 resources are done.",
}

const FILES = [
  { name: "Lecture 01 Vectors", checked: true },
  { name: "Exercise sheet 01", checked: false },
  { name: "Lecture 02 Matrices", checked: true, hover: true },
  { name: "Exercise sheet 02", checked: false },
  { name: "Lecture 03 Determinants", checked: true },
  { name: "Formula sheet", checked: false },
]
</script>

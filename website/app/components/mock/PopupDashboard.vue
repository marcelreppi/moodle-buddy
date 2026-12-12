<template>
  <MockPopupShell
    label="Moodle Buddy popup on the Moodle dashboard: a list of courses. One course has 1 new resource and a button to download it, the others have no new updates."
  >
    <div class="mb-body" style="padding-bottom: 0">
      <div class="mb-courses">
        <div class="mb-course">
          <div class="mb-course-head">
            <span>
              Linear Algebra I
              <span class="mb-dot" />
              <MockPopupIcon name="download" />
            </span>
            <span>
              <MockPopupIcon name="check" />
              <MockPopupIcon name="open" />
            </span>
          </div>
          <div class="mb-course-meta">
            <b>1 new resource</b>
            <div class="mb-course-toggle">Hide details</div>
            <div class="mb-course-detail">Lecture 03 Determinants (File)</div>
          </div>
          <span class="mb-btn" data-size="sm">Download new resources</span>
        </div>

        <div v-for="course in QUIET_COURSES" :key="course" class="mb-course">
          <div class="mb-course-head">
            <span>
              {{ course }}
              <MockPopupIcon name="download" />
            </span>
            <span>
              <MockPopupIcon name="open" />
            </span>
          </div>
          <div class="mb-course-meta">No new updates</div>
        </div>
      </div>
      <span class="mb-btn" data-size="xs">Download all</span>
    </div>
  </MockPopupShell>
</template>

<script setup lang="ts">
const QUIET_COURSES = ["Introduction to Programming", "Statistics for Data Science"]
</script>

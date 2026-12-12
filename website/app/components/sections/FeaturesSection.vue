<template>
  <section id="about">
    <div class="page-container py-20 sm:py-28">
      <p class="eyebrow">Features</p>
      <h2 class="section-heading mt-4 max-w-2xl">Less clicking, nothing missed</h2>
      <p class="text-muted mt-5 max-w-2xl text-lg">
        Moodle Buddy downloads your course material in bulk, keeps track of what your lecturers add
        and can be adjusted to your Moodle and to the way you work.
      </p>

      <div class="mt-12 grid gap-5 md:grid-cols-6">
        <FeatureCard
          class="md:col-span-6"
          wide
          icon="folder"
          title="A whole course in one click, sorted the way you want"
        >
          <template #text>
            Moodle Buddy saves every file and folder of a course at once and puts them where they
            belong. You decide what is downloaded, how the folders are built and how the files are
            named.
          </template>
          <template #extra>
            <FeaturePoints :points="CONTROLS" />
          </template>
          <FolderDemo />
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

        <FeatureCard class="md:col-span-3" icon="bell" title="Checks in the background">
          <template #text>
            While you are logged in, Moodle Buddy can scan your courses in the background and notify
            you about new files with the number of updates on its icon.
          </template>
          <MockToolbar
            class="mb-6 self-center"
            badge="3"
            label="The Moodle Buddy toolbar icon with a badge showing 3 updates."
          />
        </FeatureCard>

        <FeatureCard class="md:col-span-3" icon="filter" title="Take only what you need">
          <template #text>
            Choose files, folders or both. Or switch to the detailed view, search the list and tick
            exactly the files you want.
          </template>
          <MockPopupCourse view="detailed" excerpt />
        </FeatureCard>

        <FeatureCard
          class="md:col-span-6"
          wide
          flip
          icon="sliders"
          title="Options for every Moodle and every habit"
        >
          <template #text>
            Every university sets up Moodle a little differently, and everyone studies and teaches
            differently. Moodle Buddy comes with a long list of options to fit both.
          </template>
          <template #extra>
            <FeaturePoints :points="ADJUSTMENTS" />
          </template>
          <MockOptions />
        </FeatureCard>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
type Point = { icon: IconName; title: string; text: string }

// What can be set in the popup and in the options of the extension.
const CONTROLS: Point[] = [
  {
    icon: "folder",
    title: "Folders",
    text: "One folder per course, subfolders per section, everything in one “Moodle” folder, or no folders at all.",
  },
  {
    icon: "pencil",
    title: "File names",
    text: "Add the course, the section, a running number or the date of the last change, so files sort the way your course does.",
  },
  {
    icon: "filter",
    title: "What gets downloaded",
    text: "Everything, only what is new, or only the files you tick. Moodle folders as one ZIP file or unpacked.",
  },
]

// What the options page of the extension offers beyond the download options.
const ADJUSTMENTS: Point[] = [
  {
    icon: "globe",
    title: "For your Moodle",
    text: "Set the address of your Moodle yourself, and tell Moodle Buddy where to find course and section names if your Moodle shows them in an unusual place.",
  },
  {
    icon: "user",
    title: "For you",
    text: "How often it checks for updates, whether embedded videos, audio and images count as files, how many downloads run at once and what is selected by default.",
  },
]
</script>

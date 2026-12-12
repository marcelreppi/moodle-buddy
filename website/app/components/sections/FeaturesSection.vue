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
          icon="folder"
          title="A whole course in one click, sorted the way you want"
        >
          <template #text>
            Moodle Buddy saves every file and folder of a course at once and puts them where they
            belong. You decide what is downloaded, how the folders are built and how the files are
            named.
          </template>
          <template #extra>
            <dl class="mt-7 space-y-5">
              <div
                v-for="control in CONTROLS"
                :key="control.title"
                class="flex items-start gap-3.5"
              >
                <AppIcon :name="control.icon" class="text-accent mt-0.5 size-5 shrink-0" />
                <div>
                  <dt class="font-display text-[1.05rem] leading-tight font-extrabold">
                    {{ control.title }}
                  </dt>
                  <dd class="text-muted mt-1 text-[0.95rem] leading-snug">{{ control.text }}</dd>
                </div>
              </div>
            </dl>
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
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
// What can be set in the popup and in the options of the extension.
const CONTROLS: { icon: IconName; title: string; text: string }[] = [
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
</script>

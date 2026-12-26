<template>
  <section id="about">
    <div class="page-container py-14 sm:py-20">
      <p class="eyebrow">Features</p>
      <h2 class="section-heading mt-4 max-w-2xl">Less clicking, nothing missed</h2>

      <div class="mt-8 grid gap-4 sm:mt-10 md:grid-cols-6 md:gap-5">
        <FeatureCard
          class="md:col-span-6"
          wide
          icon="folder"
          title="A whole course in one click, sorted the way you want"
        >
          <template #text>
            Every file and folder of a course at once, in the folders and with the file names you
            choose.
          </template>
          <FolderDemo />
        </FeatureCard>

        <FeatureCard class="md:col-span-3" icon="sparkle" title="See what is new">
          <template #text>
            Moodle Buddy shows what was added since your last visit, and can download only the new
            files.
          </template>
          <MockPopupCourse only-new excerpt />
        </FeatureCard>

        <FeatureCard class="md:col-span-3" icon="grid" title="All courses from your dashboard">
          <template #text>
            See the updates of all your courses on the Moodle dashboard and download them from
            there.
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
          <MockToolbar
            class="mb-6 self-center"
            badge="3"
            label="The Moodle Buddy toolbar icon with a badge showing 3 updates."
          />
        </FeatureCard>

        <FeatureCard
          class="md:col-span-3 lg:col-span-2"
          icon="filter"
          title="Only the PDFs, or any other file type"
        >
          <template #text>
            Search for
            <code class="search-example">type:pdf</code>
            to get every PDF of a course, even when the file names have no extension. Or pick single
            files and folders.
          </template>
          <MockPopupCourse view="detailed" excerpt />
        </FeatureCard>

        <FeatureCard
          class="md:col-span-6 lg:col-span-2"
          icon="sliders"
          title="Options for every Moodle"
        >
          <template #text>
            Plenty of options to fit Moodle Buddy to your university's Moodle and to the way you
            work.
          </template>
          <MockOptions />
        </FeatureCard>
      </div>
    </div>
  </section>
</template>

<style scoped>
.search-example {
  padding: 0.1em 0.35em;
  border-radius: 0.3em;
  background: var(--sunken);
  font-size: 0.9em;
}
</style>

<template>
  <GuideArticle
    language="en"
    eyebrow="Guide"
    heading="How to download all files from a Moodle course"
    title="How to Download All Files from a Moodle Course"
    description="Two ways to download a whole Moodle course as a student: the free Moodle Buddy browser extension, or Moodle's own course download if your university enabled it."
  >
    <p class="text-xl leading-relaxed">
      The quickest way that does not depend on your university's settings is a browser extension:
      <strong>Moodle Buddy</strong>
      for Chrome and Firefox finds every file of a course and downloads them all in one click. Some
      universities also turn on Moodle's own course download.
    </p>

    <h2>Download a course with Moodle Buddy</h2>
    <ol>
      <!-- prettier-ignore -->
      <li>
        Add Moodle Buddy from the
        <a :href="CHROME_STORE_URL" class="text-link">Chrome Web Store</a>
        or
        <a :href="FIREFOX_STORE_URL" class="text-link">Firefox Add-ons</a>. It is free.
      </li>
      <li>Log into your Moodle and open the course.</li>
      <li>Click the Moodle Buddy icon in the extension bar of your browser.</li>
      <!-- prettier-ignore -->
      <li>
        Click
        <strong>Download</strong>.
      </li>
    </ol>
    <p>
      The files are saved in the download folder of your browser, in a folder named after the
      course. In the options you can also sort them by section and number the files.
    </p>

    <h2>Use Moodle's own course download</h2>
    <p>
      Moodle can pack a course into a ZIP file. If it is available, you find
      <strong>Download course content</strong>
      in the
      <strong>More</strong>
      menu of the course.
    </p>
    <ul>
      <li>
        It only appears if the administrators of your Moodle allow it and your teacher turned it on
        for the course.
      </li>
      <li>It includes files, folders, pages, and text and media areas.</li>
      <li>Administrators can limit the size of the files that are included.</li>
    </ul>
    <!-- prettier-ignore -->
    <p>
      Details are in the
      <a href="https://docs.moodle.org/en/Download_course_content" class="text-link">Moodle documentation</a>.
    </p>

    <h2>Download only the new files</h2>
    <p>
      Moodle Buddy remembers what was in a course on your last visit. When you come back, it shows
      what was added and can download only the new files. On your Moodle dashboard, it shows the
      updates of all your courses at once.
    </p>

    <h2>If something does not work</h2>
    <ul>
      <li>
        <strong>A file ends in .php:</strong>
        the entry in Moodle is usually a link to a website, not a file. Open it in your browser
        instead.
      </li>
      <li>
        <strong>A folder arrives as a ZIP file:</strong>
        Moodle packs folders this way. You can turn this off in the Moodle Buddy options.
      </li>
      <li>
        <strong>A course or section has the wrong name:</strong>
        some universities change the Moodle design a lot. You can correct the name detection in the
        options.
      </li>
    </ul>
    <p>
      Course material is usually protected by copyright. Keep the files for your own studies, and
      check the rules of your university before you share them.
    </p>
  </GuideArticle>
</template>

<script setup lang="ts">
import { CHROME_STORE_URL, FIREFOX_STORE_URL } from "~~/constants"
</script>

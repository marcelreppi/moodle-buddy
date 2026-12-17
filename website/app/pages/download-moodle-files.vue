<template>
  <GuideArticle
    language="en"
    eyebrow="Guide"
    heading="How to download all files from a Moodle course"
    title="How to Download All Files from a Moodle Course"
    description="Download a whole Moodle course in one click with Moodle Buddy, the free browser extension for Chrome and Firefox. Step by step, with help if something fails."
  >
    <p class="text-xl leading-relaxed">
      The quickest way is a browser extension:
      <strong>Moodle Buddy</strong>
      for Chrome and Firefox finds the files of a course and downloads them all in one click.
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

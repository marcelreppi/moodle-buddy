<template>
  <article class="page-container max-w-3xl py-14 sm:py-20">
    <p class="eyebrow">Legal</p>
    <h1 class="mt-5 text-[clamp(2.5rem,10vw,4rem)] leading-none font-black tracking-[-0.035em]">
      Privacy Statement
    </h1>
    <p class="text-muted mt-6">
      <strong class="text-ink">Effective Date:</strong>
      <time class="ml-1" datetime="2026-12-28">28.12.26</time>
    </p>

    <div class="article-body mt-10">
      <p class="text-xl leading-relaxed">
        <strong>Moodle Buddy</strong>
        is committed to protecting your privacy. This Privacy Statement explains which data we
        collect through our browser extension and website, what we use it for and how you can turn
        it off.
      </p>

      <h2>What We Do Not Collect</h2>
      <ul>
        <li>Your Moodle password or other login data</li>
        <li>The files you download. They are only saved to your computer</li>
      </ul>

      <h2>Data Collection</h2>
      <p>
        The Extension creates a random browser ID when it is installed. Everything it sends contains
        this ID, your browser type and the version of the Extension.
      </p>
      <!-- prettier-ignore -->
      <p>
        The data collected includes the following. Different rules apply
        <a class="text-link" href="#firefox">in Firefox</a>.
      </p>
      <ul>
        <li>
          <strong>Usage events:</strong>
          the name of the event (e.g., installation or a click on "Download"), the date and time,
          and for some events the address of the page you have open
        </li>
        <li>
          <strong>Download statistics:</strong>
          the number and total size of the downloaded files and how many downloads failed or were
          canceled
        </li>
        <li>
          <strong>Structure of Moodle pages:</strong>
          how a supported Moodle page is built, so that the Extension keeps working with different
          Moodle versions and themes. Before anything is sent, the Extension replaces all words,
          file names and long ID numbers with placeholders. The address of your Moodle, the HTML
          elements with their technical names and the kind of each link stay. This is sent for a few
          pages of each kind and when an error occurs while a page is scanned
        </li>
        <li>
          <strong>Error reports:</strong>
          the error message, the address of the affected page or file, the file name, technical
          information about your browser and operating system, an estimated Moodle version range,
          the name of the Moodle theme and the course format
        </li>
        <li>
          <strong>Messages:</strong>
          what you enter in the contact form of the Extension, including your email address if you
          provide it, and the Moodle URL from your options
        </li>
      </ul>

      <h3 id="firefox">Firefox</h3>
      <p>
        Since version 1.60, the Extension for Firefox only sends usage data and error reports if you
        allow it. Firefox asks you during the installation. If you update from an earlier version,
        the Extension asks you. You can change your choice at any time in the options page of the
        Extension, where you can also leave out the browser ID. Firefox before version 140 does not
        ask during the installation. There the Extension sends no usage data until you allow it in
        the options.
      </p>
      <p>
        If you allow it, the Extension sends usage events, download statistics, changed options and
        error reports with an estimated Moodle version range and the course format. It does not send
        the addresses or the structure of the pages you visit, file names or the name of the Moodle
        theme. Messages are sent when you submit the contact form, and the pages that open after you
        install or uninstall the Extension receive your browser ID, regardless of this choice.
      </p>

      <h3>Website</h3>
      <p>
        Our website uses the analytics tool Umami to count visits and clicks. The pages that open
        after you install or uninstall the Extension also receive your random browser ID and the
        version of the Extension. If you send feedback on the uninstall page, we receive its text.
      </p>

      <h2>Use of Collected Data</h2>
      <p>The data we collect is used solely for the following purposes:</p>
      <ul>
        <li>Monitoring the usage of the Extension</li>
        <li>Detecting and diagnosing errors and issues</li>
        <li>Improving and enhancing the features of the Extension</li>
      </ul>

      <h2>Data Protection</h2>
      <p>
        We are committed to ensuring that your data is secure. We have implemented suitable
        safeguards to secure the data we collect online.
      </p>

      <h2>Third-Party Sharing</h2>
      <p>
        We do not sell or lease your data. All data collected is used strictly internally for the
        purposes outlined in this Privacy Statement. Service providers process it on our behalf, for
        example to host it.
      </p>

      <h2>Your Choices</h2>
      <p>
        In Firefox, you decide whether the Extension sends usage data and error reports. The rest of
        this section applies to all other browsers.
      </p>
      <p>
        By using the Extension, you consent to the collection and use of your data as described in
        this Privacy Statement.
      </p>
      <p>
        You can turn off usage monitoring in the options page of the Extension. It then no longer
        sends usage events, download statistics or the structure of Moodle pages. It still sends
        error reports, the messages you write to us and a short event when it is installed or
        updated. The page that opens after you uninstall the Extension also still reports the
        uninstallation.
      </p>

      <h2>Changes to this Privacy Statement</h2>
      <p>
        We may update this Privacy Statement from time to time. Any changes will be posted on this
        page, and the effective date will be updated accordingly. We encourage you to review this
        Privacy Statement periodically to stay informed about how we are protecting your data.
      </p>

      <h2>Contact Us</h2>
      <!-- prettier-ignore -->
      <p>
        If you have any questions or concerns please contact us at
        <a data-umami-event="email" class="text-link" :href="`mailto:${CONTACT_EMAIL}`">{{ CONTACT_EMAIL }}</a>.
      </p>
    </div>
  </article>
</template>

<script setup lang="ts">
import { CONTACT_EMAIL } from "~~/constants"

usePageSeo({
  title: "Privacy Statement | Moodle Buddy",
  description:
    "Which data the Moodle Buddy browser extension and website collect, what it is used for and how to turn it off.",
  path: "/privacy",
})
</script>

<template>
  <article class="page-container max-w-3xl py-14 sm:py-20">
    <p class="eyebrow">Legal</p>
    <h1 class="mt-5 text-[clamp(2.5rem,10vw,4rem)] leading-none font-black tracking-[-0.035em]">
      Privacy Statement
    </h1>
    <p class="text-muted mt-6">
      <strong class="text-ink">Effective Date:</strong>
      <time class="ml-1" datetime="2024-05-19">19.05.24</time>
    </p>

    <div class="article-body mt-10">
      <p class="text-xl leading-relaxed">
        <strong>Moodle Buddy</strong>
        is committed to protecting your privacy. This Privacy Statement explains how we collect,
        use, and safeguard the anonymous data we gather through the use of our browser extension.
      </p>

      <h2>Data Collection</h2>
      <p>
        When you use the Extension, we collect certain anonymous data to monitor usage, detect
        errors, and improve our features. The data collected includes:
      </p>
      <ul>
        <li>Event name (e.g., plugin installation, "Download" button click, etc.)</li>
        <li>Date and time of the event</li>
        <li>Browser type</li>
        <li>Unique random browser ID</li>
        <li>Moodle URL</li>
        <li>
          For error reports: an estimated Moodle version range, the name of the Moodle theme and
          the course format
        </li>
      </ul>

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
        We do not share, sell, or lease your data to third parties. All data collected is used
        strictly internally for the purposes outlined in this Privacy Statement.
      </p>

      <h2>User Consent</h2>
      <p>
        By using the Extension, you consent to the collection and use of your data as described in
        this Privacy Statement. If you do not agree with this policy, please turn off the anonymized
        usage data collection in the options page of the Extension.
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
    "How Moodle Buddy collects, uses and safeguards the anonymous usage data gathered through the browser extension.",
  path: "/privacy",
})
</script>

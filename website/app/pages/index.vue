<template>
  <div>
    <SectionsHeroSection />
    <SectionsHowItWorksSection />
    <SectionsFeaturesSection />
    <SectionsTrustSection />
    <SectionsFaqSection />
    <SectionsInstallBand />
    <SectionsContactSection />
  </div>
</template>

<script setup lang="ts">
import {
  CHROME_STORE_URL,
  DESCRIPTION,
  FIREFOX_STORE_URL,
  GITHUB_URL,
  SITE_URL,
} from "~~/constants"

useHead({
  link: [{ rel: "canonical", href: `${SITE_URL}/` }],
  script: [
    {
      type: "application/ld+json",
      innerHTML: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        name: "Moodle Buddy",
        description: DESCRIPTION,
        url: SITE_URL,
        image: `${SITE_URL}/mb-128.png`,
        applicationCategory: "BrowserApplication",
        operatingSystem: "Chrome, Firefox",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        installUrl: [CHROME_STORE_URL, FIREFOX_STORE_URL],
        sameAs: [GITHUB_URL],
      }),
    },
  ],
})
</script>

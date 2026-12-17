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
  AUTHOR_NAME,
  CHROME_STORE_URL,
  DESCRIPTION,
  FIREFOX_STORE_URL,
  GITHUB_URL,
  LICENSE_URL,
  SITE_URL,
  TITLE,
} from "~~/constants"

usePageSeo({ title: TITLE, description: DESCRIPTION, path: "/" })

// No `aggregateRating`: Google does not allow marking up ratings taken from other websites.
const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      name: "Moodle Buddy",
      alternateName: "MoodleBuddy",
      url: `${SITE_URL}/`,
    },
    {
      "@type": "SoftwareApplication",
      name: "Moodle Buddy",
      alternateName: "MoodleBuddy",
      description: DESCRIPTION,
      url: `${SITE_URL}/`,
      image: `${SITE_URL}/mb-128.png`,
      applicationCategory: "BrowserApplication",
      operatingSystem: "Chrome, Firefox",
      isAccessibleForFree: true,
      license: LICENSE_URL,
      author: { "@type": "Person", name: AUTHOR_NAME },
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      installUrl: [CHROME_STORE_URL, FIREFOX_STORE_URL],
      sameAs: [CHROME_STORE_URL, FIREFOX_STORE_URL, GITHUB_URL],
    },
  ],
}

useHead({
  script: [{ type: "application/ld+json", innerHTML: JSON.stringify(STRUCTURED_DATA) }],
})
</script>

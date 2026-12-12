<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>

<script setup lang="ts">
import displayFont from "@fontsource-variable/red-hat-display/files/red-hat-display-latin-wght-normal.woff2?url"
import textFont from "@fontsource-variable/red-hat-text/files/red-hat-text-latin-wght-normal.woff2?url"

// Both fonts are needed for the first screen, so fetch them before the stylesheet asks for them.
useHead({
  link: [displayFont, textFont].map((href) => ({
    rel: "preload",
    as: "font",
    type: "font/woff2",
    href,
    crossorigin: "anonymous",
  })),
})
</script>

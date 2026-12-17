<template>
  <div>
    <article class="page-container max-w-3xl py-14 sm:py-20">
      <p class="eyebrow">{{ eyebrow }}</p>
      <h1
        class="mt-5 text-[clamp(2.25rem,8vw,3.5rem)] leading-[1.02] font-black tracking-[-0.035em]"
      >
        {{ heading }}
      </h1>
      <div class="article-body mt-8">
        <slot />
      </div>
      <p class="text-muted mt-11">
        <NuxtLink :to="otherLanguage.path" :hreflang="otherLanguage.code" class="text-link">
          {{ otherLanguage.label }}
        </NuxtLink>
      </p>
    </article>
    <SectionsInstallBand />
  </div>
</template>

<script setup lang="ts">
import { GUIDE_PATHS, SITE_URL } from "~~/constants"

type Language = keyof typeof GUIDE_PATHS

const OTHER_LANGUAGES = {
  en: { code: "de", label: "Diese Anleitung auf Deutsch", path: GUIDE_PATHS.de },
  de: { code: "en", label: "Read this guide in English", path: GUIDE_PATHS.en },
}

const props = defineProps<{
  language: Language
  eyebrow: string
  heading: string
  title: string
  description: string
}>()

const otherLanguage = OTHER_LANGUAGES[props.language]

usePageSeo({
  title: props.title,
  description: props.description,
  path: GUIDE_PATHS[props.language],
})

useHead({
  htmlAttrs: { lang: props.language },
  link: [
    { rel: "alternate", hreflang: "en", href: `${SITE_URL}${GUIDE_PATHS.en}` },
    { rel: "alternate", hreflang: "de", href: `${SITE_URL}${GUIDE_PATHS.de}` },
    { rel: "alternate", hreflang: "x-default", href: `${SITE_URL}${GUIDE_PATHS.en}` },
  ],
})
</script>

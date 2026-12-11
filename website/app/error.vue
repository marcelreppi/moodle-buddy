<template>
  <NuxtLayout name="minimal">
    <div class="page-container max-w-2xl py-20 sm:py-28">
      <p class="eyebrow">Error {{ error?.statusCode }}</p>
      <h1 class="mt-5 text-[clamp(2.5rem,10vw,4rem)] leading-none font-black tracking-[-0.035em]">
        {{ isNotFound ? "This page does not exist." : "Something went wrong." }}
      </h1>
      <p class="text-muted mt-6 text-lg">
        {{
          isNotFound ? "The link you followed may be outdated." : "Please try again in a moment."
        }}
      </p>
      <a href="/" class="btn btn-primary mt-8">Back to the start page</a>
    </div>
  </NuxtLayout>
</template>

<script setup lang="ts">
import type { NuxtError } from "#app"

const props = defineProps<{ error?: NuxtError }>()

const isNotFound = computed(() => props.error?.statusCode === 404)

useSeoMeta({ title: "Page not found | Moodle Buddy", robots: "noindex" })
</script>

<template>
  <div>
    <button
      class="text-accent inline-flex items-center gap-2 text-sm font-bold hover:underline"
      :data-umami-event="mobile ? 'send-to-desktop' : 'share'"
      @click="share"
    >
      <AppIcon name="external" class="size-4" />
      {{ mobile ? "Send link to my computer" : "Share Moodle Buddy" }}
    </button>
    <p role="status" class="text-muted text-sm">{{ message }}</p>
    <ShareLinks v-if="!mobile" v-show="fallback" class="mt-2" />
  </div>
</template>
<script setup lang="ts">
import { SITE_URL } from "~~/constants"

defineProps<{ mobile?: boolean }>()
const message = ref("")
const fallback = ref(false)

async function share() {
  message.value = ""
  if (navigator.share) {
    try {
      await navigator.share({ title: "Moodle Buddy", url: SITE_URL })
      return
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return
    }
  }
  fallback.value = true
  try {
    await navigator.clipboard.writeText(SITE_URL)
    message.value = "Link copied. Paste it into a message."
  } catch {
    message.value = "Copy this link to share it — " + SITE_URL
  }
}
</script>

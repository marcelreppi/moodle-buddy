<template>
  <div class="page-container max-w-2xl py-5 sm:py-6">
    <p class="eyebrow">Uninstalled</p>
    <h1 class="mt-3 text-[1.75rem] leading-tight font-black tracking-[-0.03em]">
      Sad to see you go... 😢
    </h1>

    <div
      class="border-line bg-surface mt-4 flex flex-col gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-7"
    >
      <p class="max-w-md">
        Found Moodle Buddy helpful? Leave a review on the
        <span class="only-chrome">Chrome Web Store.</span>
        <span class="only-firefox">Firefox Add-on Store.</span>
      </p>
      <button
        data-umami-event="uninstall-rate"
        class="btn btn-primary shrink-0"
        @click="openExtensionStore"
      >
        <AppIcon name="star" class="size-4" />
        Rate Moodle Buddy
      </button>
    </div>

    <div class="border-line bg-surface mt-4 rounded-2xl border p-5 sm:px-7" aria-live="polite">
      <p v-if="showSuccess" class="hint">Success! Thank you for your feedback.</p>
      <form v-else @submit.prevent="submitForm">
        <fieldset :disabled="showLoading">
          <legend class="font-display text-lg font-extrabold">
            Why did you uninstall Moodle Buddy?
          </legend>
          <div class="my-3 flex flex-wrap gap-2">
            <button
              v-for="reason in reasons"
              :key="reason"
              type="button"
              class="border-line rounded-full border px-3 py-1.5 text-sm font-medium hover:bg-sunken aria-pressed:border-accent aria-pressed:text-accent"
              :aria-pressed="selected === reason"
              @click="selected = selected === reason ? '' : reason"
            >
              {{ reason }}
            </button>
          </div>
          <label for="feedback" class="text-muted text-sm">Tell me more (optional)</label>
          <textarea
            id="feedback"
            v-model="formContent"
            rows="2"
            class="border-line bg-canvas mt-1 block w-full resize-y rounded-xl border p-3 text-base"
          />
          <p v-if="showError" role="alert" class="text-accent mt-2 text-sm">
            Couldn’t confirm delivery. Your feedback is still here. Please try again.
          </p>
          <button
            data-umami-event="uninstall-feedback"
            :disabled="!content"
            class="btn btn-primary mt-3 w-full disabled:opacity-60 sm:w-auto"
          >
            {{ showLoading ? "Sending…" : "Submit feedback" }}
          </button>
        </fieldset>
      </form>
    </div>

    <!-- prettier-ignore -->
    <p class="text-muted mt-6 text-base">
      Removed it by accident? You can add Moodle Buddy again from the
      <a
        class="text-link only-chrome"
        data-umami-event="uninstall-reinstall"
        target="_blank"
        rel="noopener noreferrer"
        :href="CHROME_STORE_URL"
      >Chrome Web Store</a><a
        class="text-link only-firefox"
        data-umami-event="uninstall-reinstall"
        target="_blank"
        rel="noopener noreferrer"
        :href="FIREFOX_STORE_URL"
      >Firefox Add-on Store</a>.
    </p>
  </div>
</template>

<script lang="ts" setup>
import { CHROME_STORE_URL, FIREFOX_STORE_URL } from "~~/constants"

const BROWSER_ID_QUERY_PARAM = "browserId"

definePageMeta({ layout: "minimal" })

useSeoMeta({
  title: "Moodle Buddy was uninstalled",
  robots: "noindex",
})

const route = useRoute()

// Only known on the client. The texts above are switched with CSS instead, see `only-firefox`.
const isFirefox = ref(false)
const browserId = ref("unknown")
const showLoading = ref(false)
const showError = ref(false)
const showSuccess = ref(false)
const formContent = ref("")
const reasons = [
  "Didn’t work on my Moodle",
  "Missing files",
  "Too complicated",
  "No longer needed",
  "Privacy concerns",
  "Other",
]
const selected = ref("")
const content = computed(() =>
  [selected.value && "Reason: " + selected.value, formContent.value.trim()]
    .filter(Boolean)
    .join("\n\n")
)

async function sendToLambda(path: string, body: object) {
  const response = await fetch(`https://api.moodlebuddy.com${path}`, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": "00ssG7y9lC6r5mP653Ate9jgFFSkK1y4zpFPcbUd",
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error("Request failed with status " + response.status)
}

function sendEvent(event: string) {
  return sendToLambda("/event", {
    event,
    browser: isFirefox.value ? "firefox" : "chrome",
    browserId: browserId.value,
    dev: false,
  })
}

function openExtensionStore() {
  window.open(isFirefox.value ? FIREFOX_STORE_URL : CHROME_STORE_URL)
}

async function submitForm() {
  if (!content.value || showLoading.value) return
  showLoading.value = true
  showError.value = false
  try {
    await sendToLambda("/feedback", { subject: "Uninstall", content: content.value })
    showSuccess.value = true
    // Analytics failure must never prompt a second submission.
    sendEvent("feedback").catch((error) => console.error(error))
  } catch {
    showError.value = true
  } finally {
    showLoading.value = false
  }
}

onMounted(() => {
  isFirefox.value = detectBrowser() === "firefox"
  browserId.value = getSingleQueryValue(route.query, BROWSER_ID_QUERY_PARAM) || "unknown"

  // A failed request must not break the page.
  sendEvent("uninstall").catch((error) => console.error(error))
})
</script>

<style scoped>
.hint {
  padding: 2.5rem 0;
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 800;
  line-height: 1.5;
  text-align: center;
}
</style>

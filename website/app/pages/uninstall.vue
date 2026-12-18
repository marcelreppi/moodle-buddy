<template>
  <div class="page-container max-w-2xl py-8 sm:py-10">
    <p class="eyebrow">Uninstalled</p>
    <h1 class="mt-3 text-[1.75rem] leading-tight font-black tracking-[-0.03em]">
      Sad to see you go... 😢
    </h1>

    <div
      class="border-line bg-surface mt-6 flex flex-col gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-7"
    >
      <p class="max-w-md">
        If Moodle Buddy was helpful to you I would appreciate a rating and a review on the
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

    <div
      class="border-line bg-surface mt-5 rounded-2xl border p-5 sm:px-7 sm:py-6"
      aria-live="polite"
    >
      <div v-if="showLoading" class="flex justify-center py-12">
        <svg class="spinner" viewBox="25 25 50 50" role="img" aria-label="Sending your feedback">
          <circle cx="50" cy="50" r="20" />
        </svg>
      </div>
      <p v-else-if="showSuccess" class="hint">
        Success! 🥳
        <br />
        Thank you very much for your feedback!
      </p>
      <form v-else @submit.prevent="submitForm">
        <label for="feedback" class="font-display block text-lg font-extrabold tracking-[-0.02em]">
          Please let me know why you uninstalled Moodle Buddy
        </label>
        <textarea
          id="feedback"
          v-model="formContent"
          rows="5"
          required
          class="border-line bg-canvas focus:border-accent mt-4 block w-full resize-y rounded-xl border p-4 text-base transition-colors outline-none"
        />
        <p v-if="showError" role="alert" class="text-accent mt-3 text-base">
          Your feedback could not be sent. Please try again.
        </p>
        <button data-umami-event="uninstall-feedback" class="btn btn-primary mt-4 w-full sm:w-auto">
          Submit
        </button>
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
const VERSION_QUERY_PARAM = "version"

definePageMeta({ layout: "minimal" })

useSeoMeta({
  title: "Moodle Buddy was uninstalled",
  robots: "noindex",
})

const route = useRoute()

// Only known on the client. The texts above are switched with CSS instead, see `only-firefox`.
const isFirefox = ref(false)
const browserId = ref("unknown")
// Extension versions that do not put their version into the uninstall link leave this unset,
// so the field is left out of the request.
const version = ref<string | undefined>(undefined)
const showLoading = ref(false)
const showError = ref(false)
const showSuccess = ref(false)
const formContent = ref("")

async function sendToLambda(path: string, body: object) {
  const response = await fetch(`https://api.moodlebuddy.com${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": "00ssG7y9lC6r5mP653Ate9jgFFSkK1y4zpFPcbUd",
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`${path} failed with status ${response.status}`)
}

function getSenderMetadata() {
  return {
    browser: isFirefox.value ? "firefox" : "chrome",
    browserId: browserId.value,
    version: version.value,
    dev: false,
  }
}

function sendEvent(event: string) {
  return sendToLambda("/event", { event, ...getSenderMetadata() })
}

function openExtensionStore() {
  window.open(isFirefox.value ? FIREFOX_STORE_URL : CHROME_STORE_URL)
}

async function submitForm() {
  if (formContent.value !== "") {
    showLoading.value = true
    showError.value = false
    try {
      await sendToLambda("/feedback", {
        subject: "Uninstall",
        content: formContent.value,
        ...getSenderMetadata(),
      })
      showSuccess.value = true
      // The feedback has arrived, so a failed analytics event must not turn it into an error.
      sendEvent("feedback").catch((error) => console.error(error))
    } catch (error) {
      // When the spinner is hidden, the form is shown again with the typed text still in it.
      showError.value = true
      console.error(error)
    } finally {
      showLoading.value = false
    }
  }
}

onMounted(() => {
  isFirefox.value = detectBrowser() === "firefox"
  browserId.value = getSingleQueryValue(route.query, BROWSER_ID_QUERY_PARAM) || "unknown"
  version.value = getSingleQueryValue(route.query, VERSION_QUERY_PARAM) || undefined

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

.spinner {
  width: 3.75em;
  transform-origin: center;
  animation: rotate 2s linear infinite;
}

.spinner circle {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2;
  stroke-dasharray: 1, 200;
  stroke-dashoffset: 0;
  stroke-linecap: round;
  animation: dash 1.5s ease-in-out infinite;
}

@keyframes rotate {
  100% {
    transform: rotate(360deg);
  }
}

@keyframes dash {
  0% {
    stroke-dasharray: 1, 200;
    stroke-dashoffset: 0;
  }
  50% {
    stroke-dasharray: 90, 200;
    stroke-dashoffset: -35px;
  }
  100% {
    stroke-dashoffset: -125px;
  }
}
</style>

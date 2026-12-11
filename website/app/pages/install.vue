<template>
  <div class="page-container py-12 sm:py-16">
    <div
      class="grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
    >
      <div>
        <p class="eyebrow">Installed</p>
        <h1
          class="mt-5 text-[clamp(2.25rem,9vw,3.5rem)] leading-[1.02] font-black tracking-[-0.035em]"
        >
          Thank you very much for installing Moodle Buddy!
        </h1>

        <h2 class="mt-12 text-2xl font-extrabold tracking-[-0.02em]">How to use</h2>
        <ol class="mt-6 space-y-6">
          <li class="step">
            <span class="step-number">1</span>
            <p>Log into your university's Moodle system</p>
          </li>
          <li class="step">
            <span class="step-number">2</span>
            <div>
              <p>Visit any of the following Moodle webpages:</p>
              <ul class="text-muted mt-3 space-y-3 text-base">
                <li v-for="page in SUPPORTED_PAGES" :key="page.name" class="page-item">
                  <span class="text-ink block font-medium">{{ page.name }}</span>
                  {{ page.hint }}
                  <code>{{ page.path }}</code>
                </li>
              </ul>
            </div>
          </li>
          <li class="step">
            <span class="step-number">3</span>
            <div>
              <p>
                Click on the Moodle Buddy logo
                <BrandLogo class="mx-0.5 inline-block size-5 align-[-0.2em]" />
                in the extension bar
              </p>
              <p class="text-muted mt-2 text-base">
                Tip: Pin Moodle Buddy via the extensions menu of your browser (the puzzle piece), so
                the logo is always in sight.
              </p>
            </div>
          </li>
          <li class="step">
            <span class="step-number">4</span>
            <p>Explore all the features Moodle Buddy has to offer</p>
          </li>
        </ol>

        <div
          class="border-line bg-surface mt-10 flex flex-wrap items-center gap-x-6 gap-y-4 rounded-2xl border p-6"
        >
          <p class="min-w-48 flex-1 font-medium">
            Looking for the full feature list or troubleshooting tips?
          </p>
          <a
            class="btn btn-secondary px-4 py-2.5 text-[0.95rem]"
            :href="informationHref"
            target="_blank"
            rel="noopener noreferrer"
            data-umami-event="install-info"
          >
            Further information
            <AppIcon name="arrow" class="size-4" />
          </a>
        </div>
      </div>

      <div class="space-y-8 lg:pt-2">
        <figure>
          <div class="visual">
            <div class="stage" aria-hidden="true" />
            <MockBrowserFrame class="relative">
              <MockPopupCourse />
            </MockBrowserFrame>
          </div>
          <figcaption class="caption">Course Page UI</figcaption>
        </figure>

        <figure>
          <div class="border-line bg-sunken panel rounded-2xl border">
            <MockPopupDashboard />
          </div>
          <figcaption class="caption">Dashboard UI</figcaption>
        </figure>
      </div>
    </div>

    <p v-if="formattedVersion" id="version" class="text-muted mt-14 text-sm">
      Moodle Buddy {{ formattedVersion }}
    </p>
  </div>
</template>

<script lang="ts" setup>
type UmamiTracker = {
  track: (eventName: string, eventData?: Record<string, string>) => void
}

type WindowWithUmami = Window & {
  umami?: UmamiTracker
}

const INSTALL_REF_QUERY_PARAM = "ref"
const DEFAULT_INSTALL_REF = "moodle-buddy-extension"
const BROWSER_ID_QUERY_PARAM = "browserId"
const VERSION_QUERY_PARAM = "version"
const INFORMATION_URL_QUERY_PARAM = "informationUrl"
const INSTALL_EVENT_NAME = "extension-install"

const SUPPORTED_PAGES = [
  { name: "Moodle Dashboard/Course Overview", hint: "URL ending on", path: "/my" },
  { name: "Any Moodle course page", hint: "URL includes", path: "/course" },
  { name: "Course activity pages", hint: "e.g. URL includes", path: "/mod/assign" },
  { name: "Moodle video page", hint: "URL includes", path: "/videoservice" },
]

definePageMeta({ layout: "minimal" })

useSeoMeta({
  title: "Moodle Buddy is installed",
  robots: "noindex",
})

const route = useRoute()

const installRef = ref(DEFAULT_INSTALL_REF)
const browserId = ref("unknown")
const version = ref("")
const informationUrl = ref("")

const formattedVersion = computed(() => (version.value ? `(v. ${version.value})` : ""))
const informationHref = computed(() => informationUrl.value || "/#about")

function getTrustedExtensionUrl(value: string): string {
  if (value.startsWith("chrome-extension://") || value.startsWith("moz-extension://")) {
    return value
  }

  return ""
}

function getUmami(): UmamiTracker | undefined {
  return (window as WindowWithUmami).umami
}

function trackInstallEvent(remainingRetries = 10) {
  const umami = getUmami()

  if (umami) {
    umami.track(INSTALL_EVENT_NAME, {
      ref: installRef.value,
      browserId: browserId.value,
      version: version.value,
    })
    return
  }

  if (remainingRetries === 0) {
    return
  }

  window.setTimeout(() => trackInstallEvent(remainingRetries - 1), 300)
}

onMounted(() => {
  installRef.value =
    getSingleQueryValue(route.query, INSTALL_REF_QUERY_PARAM) || DEFAULT_INSTALL_REF
  browserId.value = getSingleQueryValue(route.query, BROWSER_ID_QUERY_PARAM) || "unknown"
  version.value = getSingleQueryValue(route.query, VERSION_QUERY_PARAM)
  informationUrl.value = getTrustedExtensionUrl(
    getSingleQueryValue(route.query, INFORMATION_URL_QUERY_PARAM)
  )

  trackInstallEvent()
})
</script>

<style scoped>
.step {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
  font-size: 1.125rem;
  font-weight: 500;
}

.step > :last-child {
  padding-top: 0.1rem;
}

.step-number {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  background: var(--color-brand);
  color: #fff;
  font-family: var(--font-display);
  font-size: 1rem;
  font-weight: 800;
}

.step p + p,
.step ul {
  font-weight: 400;
}

.page-item {
  position: relative;
  padding-left: 1.25rem;
}

.page-item::before {
  content: "";
  position: absolute;
  top: 0.62em;
  left: 0;
  width: 0.4rem;
  height: 0.4rem;
  background: var(--color-brand);
}

code {
  padding: 0.1em 0.4em;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface);
  color: var(--ink);
  font-size: 0.875em;
}

.visual {
  position: relative;
  padding: 1.25rem 1.25rem 1.5rem 0;
  --mock-size: 12px;
}

.stage {
  position: absolute;
  top: 0;
  right: 0;
  width: 70%;
  aspect-ratio: 1;
  max-height: 100%;
  background: var(--color-brand);
}

.panel {
  display: flex;
  justify-content: center;
  padding: 2rem 1rem;
  --mock-size: 12px;
}

.panel :deep(.mb-popup) {
  border: 1px solid rgb(0 0 0 / 0.12);
  border-radius: 10px;
  box-shadow: 0 18px 40px -16px hsl(var(--shadow-color) / 0.45);
}

.caption {
  margin-top: 0.9rem;
  color: var(--muted);
  font-size: 0.9rem;
  font-weight: 600;
  text-align: center;
}

@media (min-width: 26rem) {
  .visual,
  .panel {
    --mock-size: 13px;
  }
}
</style>

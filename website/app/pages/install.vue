<template>
  <div class="page-container py-8 lg:py-10">
    <div
      class="grid grid-cols-[minmax(0,1fr)] items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]"
    >
      <div>
        <p class="eyebrow">Installed</p>
        <h1
          class="mt-3 text-[clamp(1.625rem,6vw,2.125rem)] leading-[1.1] font-black tracking-[-0.03em]"
        >
          Thank you very much for installing Moodle Buddy!
        </h1>

        <h2 class="mt-7 text-xl font-extrabold tracking-[-0.02em]">How to use</h2>
        <ol class="mt-4 space-y-3.5">
          <li class="step">
            <span class="step-number">1</span>
            <p>Log into your university's Moodle system</p>
          </li>
          <li class="step">
            <span class="step-number">2</span>
            <div>
              <p>Visit any of the following Moodle webpages:</p>
              <ul class="text-muted mt-2 space-y-1.5 text-[0.95rem]">
                <!-- prettier-ignore -->
                <li v-for="page in SUPPORTED_PAGES" :key="page.name" class="page-item">
                  <span class="text-ink font-medium">{{ page.name }}</span>
                  ({{ page.hint }} <code>{{ page.path }}</code>)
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
              <p class="text-muted mt-1 text-[0.95rem]">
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
          class="border-line bg-surface mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border px-5 py-3.5"
        >
          <p class="min-w-48 flex-1 text-[0.95rem] font-medium">
            Looking for the full feature list or troubleshooting tips?
          </p>
          <a
            class="btn btn-secondary px-3.5 py-2 text-[0.9rem]"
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

      <div class="border-line bg-sunken panel rounded-2xl border xl:-mr-16">
        <figure class="toolbar-figure">
          <MockToolbar
            highlight
            url="moodle.your-university.edu/course/view.php"
            label="The Moodle Buddy logo in the extension bar of the browser, next to the address bar."
          />
          <figcaption class="caption">The logo in the extension bar</figcaption>
        </figure>

        <div class="popups">
          <figure>
            <MockPopupCourse />
            <figcaption class="caption">Course Page UI</figcaption>
          </figure>
          <figure>
            <MockPopupDashboard />
            <figcaption class="caption">Dashboard UI</figcaption>
          </figure>
        </div>
      </div>
    </div>

    <p v-if="formattedVersion" id="version" class="text-muted mt-8 text-sm">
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
  grid-template-columns: 1.75rem minmax(0, 1fr);
  gap: 0.85rem;
  align-items: start;
  font-size: 1.0625rem;
  font-weight: 500;
  line-height: 1.45;
}

.step > :last-child {
  padding-top: 0.05rem;
}

.step-number {
  display: grid;
  place-items: center;
  width: 1.75rem;
  height: 1.75rem;
  background: var(--color-brand);
  color: #fff;
  font-family: var(--font-display);
  font-size: 0.95rem;
  font-weight: 800;
}

.step p + p,
.step ul {
  font-weight: 400;
}

.page-item {
  position: relative;
  padding-left: 1.1rem;
}

.page-item::before {
  content: "";
  position: absolute;
  top: 0.62em;
  left: 0;
  width: 0.35rem;
  height: 0.35rem;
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

/* One panel with everything the instructions talk about: the logo and the two popups. */
.panel {
  padding: 1.25rem 1rem 1.1rem;
  --mock-size: 11px;
  --toolbar-width: 23rem;
}

.toolbar-figure {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.popups {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: center;
  gap: 1.25rem 1rem;
  margin-top: 1.25rem;
}

.popups figure {
  min-width: 0;
}

.panel :deep(.mb-popup) {
  border: 1px solid rgb(0 0 0 / 0.12);
  border-radius: 10px;
  box-shadow: 0 18px 40px -16px hsl(var(--shadow-color) / 0.45);
}

.caption {
  margin-top: 0.6rem;
  color: var(--muted);
  font-size: 0.875rem;
  font-weight: 600;
  text-align: center;
}

@media (min-width: 26rem) {
  .panel {
    --mock-size: 12px;
  }
}

/* Next to the instructions, both popups fit side by side into the panel. */
@media (min-width: 80rem) {
  .panel {
    padding: 1.5rem 1rem 1.25rem;
    --mock-size: 11px;
  }

  .popups {
    flex-wrap: nowrap;
  }
}
</style>

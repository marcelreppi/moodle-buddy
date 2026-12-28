import { afterEach, describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { USAGE_DATA_CHOICE, UsageDataChoice } from "@shared/firefoxDataConsent"
import { ExtensionOptions } from "types"

// Development builds never send pages, so the tracker has to be loaded as in production
vi.stubEnv("NODE_ENV", "production")
// The shared test setup replaces the tracker, here the real one is tested
const { sendDownloadData, sendEvent, sendFeedback, sendLog, sendPageData } =
  await vi.importActual<typeof import("../tracker")>("../tracker")

const CONSENT_GIVEN = ["technicalAndInteraction"]
const CONSENT_NOT_GIVEN: string[] = []
const FIREFOX_WITHOUT_DATA_PERMISSIONS = undefined

const pageUrl = "https://moodle.example.edu/course/view.php?id=42"

interface FirefoxSettings {
  options?: Partial<ExtensionOptions>
  savedChoice?: UsageDataChoice
}

function useFirefox(
  dataCollection: string[] | undefined,
  { options = {}, savedChoice }: FirefoxSettings = {}
) {
  vi.stubEnv("API_URL", "https://api.example.org")
  vi.stubGlobal("chrome", {
    ...chrome,
    permissions: {
      getAll: vi.fn(async () => ({ permissions: [], data_collection: dataCollection })),
    },
    runtime: { ...chrome.runtime, getURL: (path: string) => `moz-extension://some-id/${path}` },
    tabs: { query: vi.fn(async () => [{ url: pageUrl }]) },
  })
  vi.mocked(chrome.storage.local.get).mockImplementation(async () => ({
    options: { ...defaultExtensionOptions, ...options },
    browserId: "test",
    firefoxUsageDataChoice: savedChoice,
  }))
  vi.mocked(fetch).mockImplementation(async () => new Response())
}

async function sendEverything() {
  await sendEvent("install", false)
  await sendEvent("view-course-page", true)
  await sendDownloadData({
    fileCount: 1,
    byteCount: 2,
    errorCount: 0,
    interruptCount: 0,
    addCount: 0,
    removeCount: 0,
  })
  await sendPageData({ page: "course", content: "<html></html>", url: pageUrl })
  await sendFeedback({ subject: "Hello", content: "E-Mail: student@example.edu" })
  await sendLog({ errorMessage: "Invalid filename", url: pageUrl })
  await settle()
}

async function settle() {
  for (let i = 0; i < 5; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

function sentRequests() {
  return vi.mocked(fetch).mock.calls.map(([url, init]) => ({
    path: new URL(String(url)).pathname,
    payload: JSON.parse(String(init?.body)),
  }))
}

describe("tracker in Firefox", () => {
  const originalChrome = chrome

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.stubGlobal("chrome", originalChrome)
  })

  it.each([
    ["the user has not given consent", CONSENT_NOT_GIVEN, undefined],
    [
      "the user withdrew the consent in Firefox",
      CONSENT_NOT_GIVEN,
      USAGE_DATA_CHOICE.WITH_BROWSER_ID,
    ],
    ["Firefox cannot ask for consent", FIREFOX_WITHOUT_DATA_PERMISSIONS, undefined],
    [
      "the user declined in an old Firefox",
      FIREFOX_WITHOUT_DATA_PERMISSIONS,
      USAGE_DATA_CHOICE.NOTHING,
    ],
  ])("sends only the contact form when %s", async (_reason, dataCollection, savedChoice) => {
    useFirefox(dataCollection, { savedChoice })

    await sendEverything()

    expect(sentRequests().map(({ path }) => path)).toEqual(["/feedback"])
    expect(sentRequests()[0].payload).not.toHaveProperty("browserId")
  })

  it.each([
    ["during the installation", CONSENT_GIVEN, undefined],
    ["in Moodle Buddy", CONSENT_GIVEN, USAGE_DATA_CHOICE.WITH_BROWSER_ID],
    ["in an old Firefox", FIREFOX_WITHOUT_DATA_PERMISSIONS, USAGE_DATA_CHOICE.WITH_BROWSER_ID],
  ])("sends technical data after consent %s", async (_place, dataCollection, savedChoice) => {
    useFirefox(dataCollection, { savedChoice })

    await sendEverything()

    const paths = sentRequests().map(({ path }) => path)
    expect(paths.sort()).toEqual(["/download", "/event", "/event", "/event", "/feedback", "/log"])
    expect(JSON.stringify(sentRequests())).not.toContain("moodle.example.edu")
    expect(sentRequests().every(({ payload }) => payload.browserId === "test")).toBe(true)
  })

  it.each([
    ["chose to leave it out", CONSENT_GIVEN, USAGE_DATA_CHOICE.WITHOUT_BROWSER_ID],
    [
      "chose to leave it out in an old Firefox",
      FIREFOX_WITHOUT_DATA_PERMISSIONS,
      USAGE_DATA_CHOICE.WITHOUT_BROWSER_ID,
    ],
    ["declined and later only allowed it in Firefox", CONSENT_GIVEN, USAGE_DATA_CHOICE.NOTHING],
  ])("sends no browser ID when the user %s", async (_reason, dataCollection, savedChoice) => {
    useFirefox(dataCollection, { savedChoice })

    await sendEverything()

    expect(sentRequests()).toHaveLength(6)
    expect(JSON.stringify(sentRequests())).not.toContain("browserId")
  })

  it("has sent an event when it is done, so that the consent can be withdrawn afterwards", async () => {
    useFirefox(CONSENT_GIVEN)

    await sendEvent("disable-tracking", false)

    expect(sentRequests()).toMatchObject([{ payload: { event: "disable-tracking" } }])
  })

  it("follows the consent in Firefox and not the option of other browsers", async () => {
    useFirefox(CONSENT_GIVEN, { options: { disableInteractionTracking: true } })

    await sendEvent("view-course-page", true)
    await settle()

    expect(sentRequests()).toMatchObject([{ path: "/event", payload: { url: "" } }])
  })

  it("leaves the Moodle address out of changed options", async () => {
    useFirefox(CONSENT_GIVEN)

    await sendEvent("modify-options", false, {
      defaultMoodleURL: { old: "", new: pageUrl },
      includeVideo: { old: true, new: false },
    })
    await settle()

    expect(sentRequests()[0].payload.eventData).toEqual({ includeVideo: { old: true, new: false } })
  })

  it("leaves everything about the website out of an error", async () => {
    useFirefox(CONSENT_GIVEN)

    await sendLog({
      errorMessage: `Access denied for ${pageUrl}`,
      page: "course",
      url: pageUrl,
      fileName: "Marine Biology/Exam.pdf",
      moodleGeneration: "4.4-4.5",
      moodleTheme: "example-university",
      courseFormat: "weeks",
    })
    await settle()

    const { payload } = sentRequests()[0]
    expect(payload).toEqual({
      errorMessage: "Access denied for [URL]",
      page: "course",
      moodleGeneration: "4.4-4.5",
      courseFormat: "weeks",
      browser: expect.any(String),
      browserId: "test",
      dev: expect.any(Boolean),
      version: "0.0.0",
    })
  })
})

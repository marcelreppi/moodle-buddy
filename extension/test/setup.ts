import { beforeEach, vi } from "vitest"

vi.mock("p-limit", () => ({
  default: vi.fn(() => (fn: () => unknown) => fn()),
}))

vi.mock("@shared/logger", () => ({
  default: {
    debug: vi.fn(),
    error: vi.fn(),
  },
}))

// Telemetry is asserted on in tests and never sent
vi.mock("../src/background-scripts/tracker", () => ({
  sendLog: vi.fn(),
  sendDownloadData: vi.fn(),
  sendEvent: vi.fn(),
  sendPageData: vi.fn(),
  sendFeedback: vi.fn(),
}))

vi.stubGlobal("navigator", { userAgent: "Vitest" })
vi.stubGlobal("chrome", {
  action: {
    setBadgeBackgroundColor: vi.fn(),
  },
  downloads: {
    download: vi.fn(),
    search: vi.fn(),
    cancel: vi.fn(),
    removeFile: vi.fn(),
    erase: vi.fn(),
    onChanged: {
      addListener: vi.fn(),
    },
  },
  runtime: {
    onMessage: {
      addListener: vi.fn(),
    },
    onConnect: {
      addListener: vi.fn(),
    },
    sendMessage: vi.fn(),
    getManifest: vi.fn(() => ({ version: "0.0.0" })),
    getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
  },
  storage: {
    local: {
      get: vi.fn(),
      set: vi.fn(),
    },
  },
})
vi.stubGlobal("fetch", vi.fn())

let nextDownloadId = 1
function applyDefaultBrowserBehaviour() {
  nextDownloadId = 1
  vi.mocked(chrome.downloads.download).mockImplementation(async () => nextDownloadId++)
  vi.mocked(chrome.downloads.search).mockImplementation(async () => [
    { fileSize: 0 } as chrome.downloads.DownloadItem,
  ])
  vi.mocked(chrome.downloads.cancel).mockImplementation(async () => undefined)
  vi.mocked(chrome.downloads.removeFile).mockImplementation(async () => undefined)
  vi.mocked(chrome.downloads.erase).mockImplementation(async () => [])
  vi.mocked(chrome.storage.local.get).mockImplementation(async () => ({}))
  vi.mocked(chrome.storage.local.set).mockImplementation(async () => undefined)
}
applyDefaultBrowserBehaviour()

// clearMocks only clears recorded calls, so reset the behaviour tests may have changed
beforeEach(() => {
  // Some test files replace the global browser API with their own
  if (typeof chrome === "undefined" || !chrome.downloads || !vi.isMockFunction(fetch)) return

  applyDefaultBrowserBehaviour()
  vi.mocked(fetch).mockImplementation(async (input) => {
    throw new TypeError(`Unexpected request in test: ${String(input)}`)
  })
})

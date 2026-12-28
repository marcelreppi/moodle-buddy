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
    download: vi.fn().mockResolvedValue(1),
    search: vi.fn().mockResolvedValue([{ fileSize: 0 }]),
    cancel: vi.fn().mockResolvedValue(undefined),
    removeFile: vi.fn().mockResolvedValue(undefined),
    erase: vi.fn().mockResolvedValue([]),
    onChanged: {
      addListener: vi.fn(),
    },
  },
  runtime: {
    onMessage: {
      addListener: vi.fn(),
    },
    sendMessage: vi.fn(),
    getManifest: vi.fn(() => ({ version: "0.0.0" })),
    getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
  },
  storage: {
    local: {
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue(undefined),
    },
  },
})
vi.stubGlobal("fetch", vi.fn())

// clearMocks only clears recorded calls, so reset the behaviour tests may have changed
let nextDownloadId = 1
beforeEach(() => {
  // Some test files replace the global browser API with their own
  if (typeof chrome === "undefined" || !chrome.downloads || !vi.isMockFunction(fetch)) return

  nextDownloadId = 1
  vi.mocked(chrome.downloads.download).mockImplementation(async () => nextDownloadId++)
  vi.mocked(chrome.downloads.search).mockImplementation(async () => [
    { fileSize: 0 } as chrome.downloads.DownloadItem,
  ])
  vi.mocked(chrome.downloads.removeFile).mockImplementation(async () => undefined)
  vi.mocked(chrome.downloads.erase).mockImplementation(async () => [])
  vi.mocked(chrome.storage.local.get).mockImplementation(async () => ({}))
  vi.mocked(chrome.storage.local.set).mockImplementation(async () => undefined)
  vi.mocked(fetch).mockImplementation(async (input) => {
    throw new TypeError(`Unexpected request in test: ${String(input)}`)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { keepAliveDuringDownloads } from "../keepAlive"

const BACKGROUND_SCRIPT_IDLE_LIMIT_MILLIS = 30_000
const HOUR_MILLIS = 60 * 60 * 1000

const search = vi.mocked(chrome.downloads.search)
let hasDownloads = true

const OWN_DOWNLOAD_ID = 1
const OTHER_DOWNLOAD_ID = 2
const isOwnDownload = (id: number) => id === OWN_DOWNLOAD_ID

function downloadWithReceivedBytes(
  bytesReceived: number,
  id = OWN_DOWNLOAD_ID
): chrome.downloads.DownloadItem[] {
  return [{ id, bytesReceived } as chrome.downloads.DownloadItem]
}

beforeEach(() => {
  vi.useFakeTimers()
  hasDownloads = true
})

afterEach(async () => {
  hasDownloads = false
  await vi.advanceTimersByTimeAsync(BACKGROUND_SCRIPT_IDLE_LIMIT_MILLIS)
  vi.useRealTimers()
})

describe("Keeping the background script alive", () => {
  it("calls the browser more often than the idle limit while a large file is loading", async () => {
    let receivedBytes = 0
    search.mockImplementation(async () => downloadWithReceivedBytes(receivedBytes++))
    keepAliveDuringDownloads(() => hasDownloads, isOwnDownload)

    for (let elapsed = 0; elapsed < HOUR_MILLIS; elapsed += BACKGROUND_SCRIPT_IDLE_LIMIT_MILLIS) {
      search.mockClear()
      await vi.advanceTimersByTimeAsync(BACKGROUND_SCRIPT_IDLE_LIMIT_MILLIS)
      expect(search).toHaveBeenCalled()
    }
  })

  it("stops when all downloads have ended", async () => {
    keepAliveDuringDownloads(() => hasDownloads, isOwnDownload)
    hasDownloads = false

    await vi.advanceTimersByTimeAsync(HOUR_MILLIS)

    expect(search).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it("stops when a paused download makes no progress anymore", async () => {
    search.mockImplementation(async () => downloadWithReceivedBytes(100))
    keepAliveDuringDownloads(() => hasDownloads, isOwnDownload)

    await vi.advanceTimersByTimeAsync(HOUR_MILLIS)

    expect(vi.getTimerCount()).toBe(0)
  })

  it("stops when only a download of another website makes progress", async () => {
    let receivedBytes = 0
    search.mockImplementation(async () =>
      downloadWithReceivedBytes(receivedBytes++, OTHER_DOWNLOAD_ID)
    )
    keepAliveDuringDownloads(() => hasDownloads, isOwnDownload)

    await vi.advanceTimersByTimeAsync(HOUR_MILLIS)

    expect(vi.getTimerCount()).toBe(0)
  })

  it("stops when the browser does not tell about the downloads", async () => {
    search.mockRejectedValue(new Error("Downloads are not available"))
    keepAliveDuringDownloads(() => hasDownloads, isOwnDownload)

    await vi.advanceTimersByTimeAsync(HOUR_MILLIS)

    expect(vi.getTimerCount()).toBe(0)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { keepAliveDuringDownloads } from "../keepAlive"

const BACKGROUND_SCRIPT_IDLE_LIMIT_MILLIS = 30_000
const HOUR_MILLIS = 60 * 60 * 1000

const search = vi.mocked(chrome.downloads.search)
let hasDownloads = true

function downloadWithReceivedBytes(bytesReceived: number): chrome.downloads.DownloadItem[] {
  return [{ bytesReceived } as chrome.downloads.DownloadItem]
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
    keepAliveDuringDownloads(() => hasDownloads)

    for (let elapsed = 0; elapsed < HOUR_MILLIS; elapsed += BACKGROUND_SCRIPT_IDLE_LIMIT_MILLIS) {
      search.mockClear()
      await vi.advanceTimersByTimeAsync(BACKGROUND_SCRIPT_IDLE_LIMIT_MILLIS)
      expect(search).toHaveBeenCalled()
    }
  })

  it("stops when all downloads have ended", async () => {
    keepAliveDuringDownloads(() => hasDownloads)
    hasDownloads = false

    await vi.advanceTimersByTimeAsync(HOUR_MILLIS)

    expect(search).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it("stops when a paused download makes no progress anymore", async () => {
    search.mockImplementation(async () => downloadWithReceivedBytes(100))
    keepAliveDuringDownloads(() => hasDownloads)

    await vi.advanceTimersByTimeAsync(HOUR_MILLIS)

    expect(vi.getTimerCount()).toBe(0)
  })
})

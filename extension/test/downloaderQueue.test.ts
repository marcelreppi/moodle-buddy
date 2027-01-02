import { afterEach, describe, expect, it, vi } from "vitest"

import {
  MOODLE,
  chromeDownloadMock,
  downloadedFileNames,
  lastProgress,
  pluginFile,
  settle,
  startDownload,
} from "./support"

const MAX_CONCURRENT_TWO = 2
const THREE_FILES = 3
const FOUR_FILES = 4
const FIVE_FILES = 5
const MICROTASK_FLUSH_ROUNDS = 10
const FIRST_DOWNLOAD_ID = 1
const SECOND_DOWNLOAD_ID = 2
const THIRD_DOWNLOAD_ID = 3
const FOURTH_DOWNLOAD_ID = 4
const LOGIN_PAGE_SIZE_BYTES = 120

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function numberedPluginFiles(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const fileNumber = index + 1
    return pluginFile({
      href: `${MOODLE}/pluginfile.php/11/mod_resource/content/1/file-${fileNumber}.pdf`,
      name: `file-${fileNumber}.pdf`,
      resourceIndex: fileNumber,
    })
  })
}

async function flushMicrotasks() {
  for (let i = 0; i < MICROTASK_FLUSH_ROUNDS; i++) {
    await Promise.resolve()
  }
}

describe("Downloader event-driven queue", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("never exceeds maxConcurrentDownloads while chrome.downloads.download promises are pending", async () => {
    const pendingCalls: Array<Deferred<number>> = []
    chromeDownloadMock.mockImplementation(() => {
      const deferred = createDeferred<number>()
      pendingCalls.push(deferred)
      return deferred.promise
    })

    const downloader = startDownload(numberedPluginFiles(FIVE_FILES), {
      maxConcurrentDownloads: MAX_CONCURRENT_TWO,
    })
    await settle()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(MAX_CONCURRENT_TWO)
    expect(downloadedFileNames()).toEqual(["Physics/file-1.pdf", "Physics/file-2.pdf"])

    pendingCalls[0].resolve(FIRST_DOWNLOAD_ID)
    await settle()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(MAX_CONCURRENT_TWO)

    pendingCalls[1].resolve(SECOND_DOWNLOAD_ID)
    await settle()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(MAX_CONCURRENT_TWO)

    await downloader.onCompleted(FIRST_DOWNLOAD_ID)
    await settle()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(THREE_FILES)
    expect(downloadedFileNames()).toEqual([
      "Physics/file-1.pdf",
      "Physics/file-2.pdf",
      "Physics/file-3.pdf",
    ])
  })

  it("starts the next queued file immediately on completion without waiting for a timer", async () => {
    vi.useFakeTimers()

    const downloader = startDownload(numberedPluginFiles(FOUR_FILES), {
      maxConcurrentDownloads: MAX_CONCURRENT_TWO,
    })
    await flushMicrotasks()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(MAX_CONCURRENT_TWO)
    expect(vi.getTimerCount()).toBe(0)

    await downloader.onCompleted(FIRST_DOWNLOAD_ID)
    await flushMicrotasks()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(THREE_FILES)
    expect(downloadedFileNames()).toEqual([
      "Physics/file-1.pdf",
      "Physics/file-2.pdf",
      "Physics/file-3.pdf",
    ])
    expect(vi.getTimerCount()).toBe(0)

    await downloader.onCompleted(SECOND_DOWNLOAD_ID)
    await flushMicrotasks()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(FOUR_FILES)
    expect(downloadedFileNames()).toEqual([
      "Physics/file-1.pdf",
      "Physics/file-2.pdf",
      "Physics/file-3.pdf",
      "Physics/file-4.pdf",
    ])

    await downloader.onCompleted(THIRD_DOWNLOAD_ID)
    await downloader.onCompleted(FOURTH_DOWNLOAD_ID)
    await flushMicrotasks()

    expect(downloader.isDone()).toBe(true)
    expect(lastProgress()).toMatchObject({
      isDone: true,
      completed: FOUR_FILES,
      total: FOUR_FILES,
      errors: 0,
    })
  })

  it("starts the next queued file immediately on interruption without waiting for a timer", async () => {
    vi.useFakeTimers()

    const downloader = startDownload(numberedPluginFiles(THREE_FILES), {
      maxConcurrentDownloads: MAX_CONCURRENT_TWO,
    })
    await flushMicrotasks()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(MAX_CONCURRENT_TWO)

    await downloader.onInterrupted(FIRST_DOWNLOAD_ID, "NETWORK_FAILED")
    await flushMicrotasks()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(THREE_FILES)
    expect(downloadedFileNames()).toEqual([
      "Physics/file-1.pdf",
      "Physics/file-2.pdf",
      "Physics/file-3.pdf",
    ])
    expect(vi.getTimerCount()).toBe(0)

    await downloader.onCompleted(SECOND_DOWNLOAD_ID)
    await downloader.onCompleted(THIRD_DOWNLOAD_ID)
    await flushMicrotasks()

    expect(downloader.isDone()).toBe(true)
    expect(lastProgress()).toMatchObject({ isDone: true, completed: 2, total: 2, errors: 1 })
  })

  it("publishes failure details before completion when the next file finishes during deferred cleanup", async () => {
    vi.useFakeTimers()
    const removeFile = createDeferred<void>()
    vi.mocked(chrome.downloads.removeFile).mockImplementationOnce(() => removeFile.promise)
    vi.mocked(chrome.downloads.search).mockImplementationOnce(async () => [
      {
        mime: "text/html",
        finalUrl: `${MOODLE}/login/index.php`,
        fileSize: LOGIN_PAGE_SIZE_BYTES,
      } as chrome.downloads.DownloadItem,
    ])

    const downloader = startDownload(numberedPluginFiles(2), {
      maxConcurrentDownloads: 1,
    })
    await flushMicrotasks()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(1)

    const wrongContentCompletion = downloader.onCompleted(FIRST_DOWNLOAD_ID)
    await flushMicrotasks()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(2)
    expect(downloadedFileNames()).toEqual(["Physics/file-1.pdf", "Physics/file-2.pdf"])
    expect(vi.getTimerCount()).toBe(0)

    await downloader.onCompleted(SECOND_DOWNLOAD_ID)
    await flushMicrotasks()

    expect(downloader.isDone()).toBe(false)

    removeFile.resolve()
    await wrongContentCompletion
    await flushMicrotasks()

    expect(downloader.isDone()).toBe(true)
    const progressMessages = vi
      .mocked(chrome.runtime.sendMessage)
      .mock.calls.map(([message]) => message as { isDone?: boolean; failure?: unknown })
      .filter((message) => "isDone" in message)
    const failureIndex = progressMessages.findIndex((message) => message.failure !== undefined)
    const doneIndex = progressMessages.findIndex((message) => message.isDone === true)
    expect(failureIndex).toBeGreaterThanOrEqual(0)
    expect(doneIndex).toBeGreaterThan(failureIndex)
    expect(lastProgress()).toMatchObject({ isDone: true, completed: 1, total: 1, errors: 1 })
  })

  it("does not double-count a wrong-content file when cancelled during deferred cleanup", async () => {
    const removeFile = createDeferred<void>()
    vi.mocked(chrome.downloads.removeFile).mockImplementationOnce(() => removeFile.promise)
    vi.mocked(chrome.downloads.search).mockImplementationOnce(async () => [
      {
        mime: "text/html",
        finalUrl: `${MOODLE}/login/index.php`,
        fileSize: LOGIN_PAGE_SIZE_BYTES,
      } as chrome.downloads.DownloadItem,
    ])

    const downloader = startDownload(numberedPluginFiles(1), {
      maxConcurrentDownloads: 1,
    })
    await flushMicrotasks()

    const wrongContentCompletion = downloader.onCompleted(FIRST_DOWNLOAD_ID)
    await flushMicrotasks()

    await downloader.cancel()
    expect(lastProgress()).toMatchObject({ isDone: false, completed: 0, total: 0, errors: 1 })

    removeFile.resolve()
    await wrongContentCompletion
    await flushMicrotasks()

    expect(downloader.isDone()).toBe(true)
    expect(lastProgress()).toMatchObject({ isDone: true, completed: 0, total: 0, errors: 1 })
  })

  it("frees the starting slot and starts the next queued file when chrome.downloads.download rejects", async () => {
    vi.useFakeTimers()
    const firstCall = createDeferred<number>()
    const secondCall = createDeferred<number>()
    const thirdCall = createDeferred<number>()
    chromeDownloadMock
      .mockImplementationOnce(() => firstCall.promise)
      .mockImplementationOnce(() => secondCall.promise)
      .mockImplementationOnce(() => thirdCall.promise)

    const downloader = startDownload(numberedPluginFiles(THREE_FILES), {
      maxConcurrentDownloads: MAX_CONCURRENT_TWO,
    })
    await flushMicrotasks()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(MAX_CONCURRENT_TWO)

    firstCall.reject(new Error("Invalid URL"))
    await flushMicrotasks()

    expect(chromeDownloadMock).toHaveBeenCalledTimes(THREE_FILES)
    expect(downloadedFileNames()).toEqual([
      "Physics/file-1.pdf",
      "Physics/file-2.pdf",
      "Physics/file-3.pdf",
    ])
    expect(vi.getTimerCount()).toBe(0)

    secondCall.resolve(SECOND_DOWNLOAD_ID)
    thirdCall.resolve(THIRD_DOWNLOAD_ID)
    await flushMicrotasks()

    await downloader.onCompleted(SECOND_DOWNLOAD_ID)
    await downloader.onCompleted(THIRD_DOWNLOAD_ID)
    await flushMicrotasks()

    expect(downloader.isDone()).toBe(true)
    expect(lastProgress()).toMatchObject({ isDone: true, completed: 2, total: 2, errors: 1 })
  })

  it("cancels cleanly while files are in-progress, starting, and queued", async () => {
    const firstCall = createDeferred<number>()
    const secondCall = createDeferred<number>()
    chromeDownloadMock
      .mockImplementationOnce(() => firstCall.promise)
      .mockImplementationOnce(() => secondCall.promise)

    const downloader = startDownload(numberedPluginFiles(FIVE_FILES), {
      maxConcurrentDownloads: MAX_CONCURRENT_TWO,
    })
    await settle()

    firstCall.resolve(FIRST_DOWNLOAD_ID)
    await settle()
    expect(chromeDownloadMock).toHaveBeenCalledTimes(MAX_CONCURRENT_TWO)

    await downloader.cancel()
    expect(chrome.downloads.cancel).toHaveBeenCalledWith(FIRST_DOWNLOAD_ID)
    expect(downloader.isDone()).toBe(false)

    secondCall.resolve(SECOND_DOWNLOAD_ID)
    await settle()
    expect(chrome.downloads.cancel).toHaveBeenCalledWith(SECOND_DOWNLOAD_ID)

    await downloader.onInterrupted(FIRST_DOWNLOAD_ID, "USER_CANCELED")
    await settle()

    expect(downloader.isDone()).toBe(true)
    expect(chromeDownloadMock).toHaveBeenCalledTimes(MAX_CONCURRENT_TWO)
    expect(lastProgress()).toMatchObject({ isDone: true, completed: 0, total: 0, errors: 0 })
  })

  it("cancels cleanly when a starting download rejects after cancel and never starts queued files", async () => {
    const firstCall = createDeferred<number>()
    const secondCall = createDeferred<number>()
    chromeDownloadMock
      .mockImplementationOnce(() => firstCall.promise)
      .mockImplementationOnce(() => secondCall.promise)

    const downloader = startDownload(numberedPluginFiles(FIVE_FILES), {
      maxConcurrentDownloads: MAX_CONCURRENT_TWO,
    })
    await settle()

    firstCall.resolve(FIRST_DOWNLOAD_ID)
    await settle()

    await downloader.cancel()
    secondCall.reject(new Error("Download canceled"))
    await settle()

    await downloader.onInterrupted(FIRST_DOWNLOAD_ID, "USER_CANCELED")
    await settle()

    expect(downloader.isDone()).toBe(true)
    expect(chromeDownloadMock).toHaveBeenCalledTimes(MAX_CONCURRENT_TWO)
    expect(lastProgress()).toMatchObject({ isDone: true, completed: 0, total: 0, errors: 0 })
  })
})

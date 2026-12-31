import { describe, expect, it, vi } from "vitest"

import { sendDownloadData, sendLog } from "../src/background-scripts/tracker"
import { COMMANDS } from "../src/shared/constants"
import type { Activity, Resource } from "../src/types"
import {
  COURSE_LINK,
  MOODLE,
  chromeDownloadMock,
  createDownloadObserver,
  downloadedFileNames,
  fileResource,
  folderResource,
  htmlPage,
  lastProgress,
  mockFetch,
  onDownloadChanged,
  onMessage,
  pluginFile,
  sendDownloadMessage,
  settle,
  startDownload,
  startObservedDownload,
  urlResource,
  waitForDownloads,
} from "./support"

let messageId = 0
function startDownloadByMessage(
  resources: Resource[],
  id = `message-${messageId++}`,
  courseLink = COURSE_LINK
) {
  return sendDownloadMessage(resources, {
    id,
    courseLink,
    diagnostics: { moodleTheme: "classic", courseFormat: "weeks" },
  })
}

function downloadChange(
  id: number,
  state: "complete" | "interrupted" | "in_progress",
  error?: string
) {
  return onDownloadChanged({
    id,
    state: { current: state, previous: "in_progress" },
    ...(error === undefined ? {} : { error: { current: error } }),
  })
}

async function expectDone(expected: { completed: number; errors: number }) {
  await vi.waitFor(() => {
    expect(lastProgress()).toMatchObject({ isDone: true, total: expected.completed, ...expected })
  })
}

describe("Downloader completion", () => {
  it("allows another attempt on the same course after every request failed before saving", async () => {
    const resource = fileResource()
    mockFetch({ [resource.href]: { status: 404 } })
    await startDownloadByMessage([resource], "same-course")
    await expectDone({ completed: 0, errors: 1 })
    expect(lastProgress()?.failure).toEqual({ name: resource.name, reason: "NOT_FOUND" })
    expect(sendLog).toHaveBeenCalledWith(
      expect.objectContaining({ moodleTheme: "classic", courseFormat: "weeks" })
    )
    expect(sendDownloadData).not.toHaveBeenCalledWith(
      expect.objectContaining({ moodleTheme: "classic" })
    )

    await startDownloadByMessage([pluginFile()], "same-course")
    await waitForDownloads(1)
    await downloadChange(1, "complete")
    await expectDone({ completed: 1, errors: 0 })
    expect(lastProgress()?.failure).toBeUndefined()
  })

  it("finishes with an error when the request for a file fails", async () => {
    mockFetch({ [fileResource().href]: new TypeError("Failed to fetch") })

    startDownload([fileResource()])

    await expectDone({ completed: 0, errors: 1 })
    expect(lastProgress()?.failure).toEqual({ name: fileResource().name, reason: "NETWORK" })
    expect(chromeDownloadMock).not.toHaveBeenCalled()
    expect(sendLog).toHaveBeenCalledWith(
      expect.objectContaining({ errorMessage: "Failed to fetch", url: fileResource().href })
    )
    expect(sendDownloadData).toHaveBeenCalledWith(
      expect.objectContaining({ fileCount: 0, errorCount: 1, addCount: 1 })
    )
  })

  it("finishes with an error when the request for a folder page fails", async () => {
    mockFetch({
      [folderResource().href]: new TypeError("NetworkError when attempting to fetch resource."),
    })

    startDownload([folderResource()])

    await expectDone({ completed: 0, errors: 1 })
  })

  it("finishes with an error when a folder page has a download button without an id", async () => {
    mockFetch({
      [folderResource().href]: {
        body: htmlPage(
          `<form method="post" action="${MOODLE}/mod/folder/download_folder.php"></form>`
        ),
      },
    })

    startDownload([folderResource()])

    await expectDone({ completed: 0, errors: 1 })
  })

  it("finishes with an error when the browser rejects the download", async () => {
    chromeDownloadMock.mockRejectedValue(new Error("Invalid URL"))

    startDownload([pluginFile({ href: "" })])

    await expectDone({ completed: 0, errors: 1 })
    expect(sendLog).toHaveBeenCalledWith(expect.objectContaining({ errorMessage: "Invalid URL" }))
  })

  it("finishes with an error when a file name cannot be built", async () => {
    startDownload([pluginFile({ name: undefined as unknown as string })])

    await expectDone({ completed: 0, errors: 1 })
  })

  it("skips a resource that is not downloadable", async () => {
    const activity: Activity = {
      ...pluginFile(),
      type: "activity",
      activityType: "forum",
      href: `${MOODLE}/mod/forum/view.php?id=5`,
    }

    startDownload([activity])

    await expectDone({ completed: 0, errors: 0 })
  })

  it("counts one error per folder file that cannot be started and downloads the rest", async () => {
    mockFetch({
      [folderResource().href]: {
        body: htmlPage(`
          <a href="http://[broken/pluginfile.php/41/mod_folder/content/2/broken.pdf">broken</a>
          <a href="${MOODLE}/pluginfile.php/41/mod_folder/content/2/sheet.pdf">sheet.pdf</a>
        `),
      },
    })

    await startDownloadByMessage([folderResource()])
    await waitForDownloads(1)
    expect(downloadedFileNames()).toEqual(["Physics/Exercises/sheet.pdf"])
    expect(lastProgress()).toMatchObject({ isDone: false, total: 1, errors: 1 })

    await downloadChange(1, "complete")

    await expectDone({ completed: 1, errors: 1 })
  })

  it("does not report a folder as done before its files were started", async () => {
    mockFetch({
      [folderResource().href]: {
        body: htmlPage(
          `<a href="${MOODLE}/pluginfile.php/41/mod_folder/content/2/sheet.pdf">sheet.pdf</a>`
        ),
      },
    })

    startDownload([folderResource()])
    await waitForDownloads(1)
    await settle()

    const progressMessages = vi
      .mocked(chrome.runtime.sendMessage)
      .mock.calls.map(([message]) => message as unknown as { isDone: boolean })
    expect(progressMessages.some((message) => message.isDone)).toBe(false)
    expect(sendDownloadData).not.toHaveBeenCalled()
  })

  it("finishes an empty folder without errors", async () => {
    mockFetch({ [folderResource().href]: { body: htmlPage("<p>No files</p>") } })

    startDownload([folderResource()], { downloadFolderAsZip: false })

    await expectDone({ completed: 0, errors: 0 })
  })

  it("ends every resource as saved, failed or skipped", async () => {
    const failing = fileResource({ href: `${MOODLE}/mod/resource/view.php?id=22` })
    const interrupted = pluginFile({ name: "interrupted.pdf" })
    const activity = { ...pluginFile(), type: "activity" } as unknown as Resource
    mockFetch({ [failing.href]: new TypeError("Failed to fetch") })

    await startDownloadByMessage([pluginFile(), failing, activity, interrupted])
    await waitForDownloads(2)
    expect(lastProgress()).toMatchObject({ isDone: false, completed: 0, total: 2, errors: 1 })

    await downloadChange(1, "complete")
    await downloadChange(2, "interrupted")

    await expectDone({ completed: 1, errors: 2 })
    expect(sendDownloadData).toHaveBeenCalledOnce()
    expect(sendDownloadData).toHaveBeenCalledWith({
      fileCount: 1,
      byteCount: 0,
      errorCount: 1,
      interruptCount: 1,
      addCount: 4,
      removeCount: 1,
      interruptReasons: { UNKNOWN: 1 },
    })
  })

  it("reports why downloads were interrupted", async () => {
    const resources = ["a.pdf", "b.pdf", "c.pdf", "d.pdf"].map((name) => pluginFile({ name }))
    await startDownloadByMessage(resources)
    await waitForDownloads(4)

    await downloadChange(1, "interrupted", "NETWORK_FAILED")
    expect(lastProgress()?.failure).toEqual({ name: "a.pdf", reason: "NETWORK" })
    await downloadChange(2, "interrupted", "NETWORK_FAILED")
    await downloadChange(3, "interrupted", "FILE_NO_SPACE")
    expect(lastProgress()?.failure).toEqual({ name: "c.pdf", reason: "NO_SPACE" })
    // Only the reason codes of the browsers are reported, never free text
    await downloadChange(4, "interrupted", "Could not save /home/someone/file.pdf")

    await expectDone({ completed: 0, errors: 4 })
    expect(lastProgress()?.failure).toEqual({ name: "d.pdf", reason: "UNKNOWN" })
    expect(sendDownloadData).toHaveBeenCalledWith(
      expect.objectContaining({
        interruptCount: 4,
        interruptReasons: { NETWORK_FAILED: 2, FILE_NO_SPACE: 1, UNKNOWN: 1 },
      })
    )
  })

  it("reports no reasons when nothing was interrupted", async () => {
    await startDownloadByMessage([pluginFile()])
    await waitForDownloads(1)

    await downloadChange(1, "complete")

    await expectDone({ completed: 1, errors: 0 })
    expect(sendDownloadData).toHaveBeenCalledWith(
      expect.objectContaining({ interruptCount: 0, interruptReasons: {} })
    )
  })

  it("keeps tracking its downloads when another download in the browser changes", async () => {
    await startDownloadByMessage([pluginFile()])
    await waitForDownloads(1)

    await downloadChange(999, "complete")
    await downloadChange(1, "complete")

    await expectDone({ completed: 1, errors: 0 })
  })

  it("finishes when the size of a finished download cannot be read", async () => {
    vi.mocked(chrome.downloads.search).mockRejectedValue(new Error("Download not found"))
    await startDownloadByMessage([pluginFile()])
    await waitForDownloads(1)

    await downloadChange(1, "complete")

    await expectDone({ completed: 1, errors: 0 })
  })

  it("reports the end of a download when the statistics cannot be stored", async () => {
    vi.mocked(chrome.storage.local.set).mockRejectedValue(new Error("QUOTA_BYTES quota exceeded"))
    await startDownloadByMessage([pluginFile()])
    await waitForDownloads(1)

    await downloadChange(1, "complete")

    await expectDone({ completed: 1, errors: 0 })
  })

  it("cancels a download that the browser starts only after the student cancelled", async () => {
    let answerOfServer!: (id: number) => void
    chromeDownloadMock.mockImplementation(
      () => new Promise((resolve) => (answerOfServer = resolve))
    )
    const downloader = startDownload([pluginFile()])
    await waitForDownloads(1)

    await downloader.cancel()
    answerOfServer(1)
    await settle()

    expect(chrome.downloads.cancel).toHaveBeenCalledWith(1)
    await expectDone({ completed: 0, errors: 0 })
  })

  it("counts a file that was saved while the student cancelled", async () => {
    let tellDetails!: (details: chrome.downloads.DownloadItem[]) => void
    vi.mocked(chrome.downloads.search).mockImplementationOnce(
      () => new Promise((resolve) => (tellDetails = resolve))
    )
    const downloader = startDownload([pluginFile()])
    await waitForDownloads(1)
    await settle()

    const completion = downloader.onCompleted(1)
    await downloader.cancel()
    tellDetails([{ fileSize: 5 } as chrome.downloads.DownloadItem])
    await completion

    await expectDone({ completed: 1, errors: 0 })
    expect(sendDownloadData).toHaveBeenCalledTimes(1)
    expect(sendDownloadData).toHaveBeenCalledWith(
      expect.objectContaining({ fileCount: 1, byteCount: 5, removeCount: 0 })
    )
  })

  it("cancels the other downloads when the browser refuses to cancel one of them", async () => {
    const downloader = startDownload([pluginFile(), pluginFile()])
    await waitForDownloads(2)
    await settle()
    vi.mocked(chrome.downloads.cancel).mockRejectedValueOnce(
      new Error("Download 1 is already complete")
    )

    await downloader.cancel()

    expect(chrome.downloads.cancel).toHaveBeenCalledWith(2)
  })

  it("does not count files twice when a download is cancelled", async () => {
    let answerFolderRequest: (response: { body: string }) => void = () => {}
    mockFetch({
      [folderResource().href]: () =>
        new Promise((resolve) => {
          answerFolderRequest = resolve
        }),
    })
    const downloader = startDownload([folderResource(), pluginFile()], {
      downloadFolderAsZip: false,
    })
    await waitForDownloads(1)

    await downloader.cancel()
    answerFolderRequest({
      body: htmlPage(
        `<a href="${MOODLE}/pluginfile.php/41/mod_folder/content/2/sheet.pdf">sheet.pdf</a>`
      ),
    })
    await settle()

    // Only the download that was already running is still expected
    expect(lastProgress()).toMatchObject({ total: 1, completed: 0, errors: 0 })
    expect(chromeDownloadMock).toHaveBeenCalledTimes(1)
    await downloader.onInterrupted(1, "USER_CANCELED")
    await expectDone({ completed: 0, errors: 0 })
    expect(lastProgress()?.failure).toBeUndefined()
  })

  it("cancels only the download of the course whose popup the student cancels", async () => {
    const otherCourseLink = `${MOODLE}/course/view.php?id=2`
    await startDownloadByMessage([pluginFile()])
    await startDownloadByMessage([pluginFile()], "other-course", otherCourseLink)
    await waitForDownloads(2)
    await settle()

    await onMessage({ command: COMMANDS.CANCEL_DOWNLOAD, courseLink: otherCourseLink })
    expect(chrome.downloads.cancel).toHaveBeenCalledTimes(1)
    expect(chrome.downloads.cancel).toHaveBeenCalledWith(2)

    await downloadChange(1, "complete")
    await expectDone({ completed: 1, errors: 0 })
    expect(lastProgress()?.courseLink).toBe(COURSE_LINK)
  })

  describe("saved resources", () => {
    const saved = pluginFile({ name: "saved.pdf", href: `${MOODLE}/pluginfile.php/1/saved.pdf` })
    const other = pluginFile({ name: "other.pdf", href: `${MOODLE}/pluginfile.php/2/other.pdf` })
    const sheet = `${MOODLE}/pluginfile.php/41/mod_folder/content/2/sheet.pdf`
    const notes = `${MOODLE}/pluginfile.php/41/mod_folder/content/2/notes.pdf`
    const folderWithTwoFiles = {
      body: htmlPage(`<a href="${sheet}">sheet.pdf</a><a href="${notes}">notes.pdf</a>`),
    }

    it("reports a saved file at once and the end only after the last file", async () => {
      const { downloader, observer, savedHrefs } = startObservedDownload([saved, other])
      await waitForDownloads(2)

      await downloader.onCompleted(1)
      await settle()

      expect(observer.onStart).toHaveBeenCalledOnce()
      expect(savedHrefs()).toEqual([saved.href])
      expect(observer.onEnd).not.toHaveBeenCalled()
    })

    it("reports a saved file and leaves out an interrupted one", async () => {
      const { downloader, observer, savedHrefs } = startObservedDownload([saved, other])
      await waitForDownloads(2)

      await downloader.onCompleted(1)
      await downloader.onInterrupted(2, "NETWORK_FAILED")

      await expectDone({ completed: 1, errors: 1 })
      expect(observer.onEnd).toHaveBeenCalledOnce()
      expect(savedHrefs()).toEqual([saved.href])
    })

    it("leaves out a file that Moodle did not send", async () => {
      const missing = fileResource()
      mockFetch({ [missing.href]: { status: 404 } })
      const { downloader, savedHrefs } = startObservedDownload([missing, saved])
      await waitForDownloads(1)

      await downloader.onCompleted(1)

      await expectDone({ completed: 1, errors: 1 })
      expect(savedHrefs()).toEqual([saved.href])
    })

    it("leaves out a file in whose place the login page was saved", async () => {
      vi.mocked(chrome.downloads.search).mockImplementation(async () => [
        {
          mime: "text/html",
          finalUrl: `${MOODLE}/login/index.php`,
        } as chrome.downloads.DownloadItem,
      ])
      const { downloader, savedHrefs } = startObservedDownload([saved])
      await waitForDownloads(1)

      await downloader.onCompleted(1)

      await expectDone({ completed: 0, errors: 1 })
      expect(savedHrefs()).toEqual([])
    })

    it("reports a file under the address of its resource, not of the file it led to", async () => {
      const resource = fileResource()
      mockFetch({
        [resource.href]: {
          url: `${MOODLE}/pluginfile.php/21/mod_resource/content/1/notes.pdf`,
          contentType: "application/pdf",
        },
      })
      const { downloader, savedHrefs } = startObservedDownload([resource])
      await waitForDownloads(1)

      await downloader.onCompleted(1)

      await expectDone({ completed: 1, errors: 0 })
      expect(savedHrefs()).toEqual([resource.href])
    })

    it("reports a folder once all of its files are saved", async () => {
      mockFetch({ [folderResource().href]: folderWithTwoFiles })
      const { downloader, savedHrefs } = startObservedDownload([folderResource()], {
        downloadFolderAsZip: false,
      })
      await waitForDownloads(2)

      await downloader.onCompleted(1)
      await downloader.onCompleted(2)

      await expectDone({ completed: 2, errors: 0 })
      expect(savedHrefs()).toEqual([folderResource().href])
    })

    it("leaves out a folder of which one file failed", async () => {
      mockFetch({ [folderResource().href]: folderWithTwoFiles })
      const { downloader, savedHrefs } = startObservedDownload([folderResource(), saved], {
        downloadFolderAsZip: false,
      })
      await waitForDownloads(3)

      await downloader.onCompleted(1)
      await downloader.onInterrupted(2, "NETWORK_FAILED")
      await downloader.onCompleted(3)

      await expectDone({ completed: 2, errors: 1 })
      expect(savedHrefs()).toEqual([saved.href])
    })

    it("reports a link to a web page, for which there is nothing to save", async () => {
      const link = urlResource({ linksToFile: false })
      mockFetch({ [link.href]: { url: "https://example.org/article" } })
      const { savedHrefs } = startObservedDownload([link])

      await expectDone({ completed: 0, errors: 0 })
      expect(savedHrefs()).toEqual([link.href])
    })

    it("reports an empty folder", async () => {
      mockFetch({ [folderResource().href]: { body: htmlPage("<p>No files</p>") } })
      const { savedHrefs } = startObservedDownload([folderResource()], {
        downloadFolderAsZip: false,
      })

      await expectDone({ completed: 0, errors: 0 })
      expect(savedHrefs()).toEqual([folderResource().href])
    })

    it("reports only the files that were saved before the student cancelled", async () => {
      const { downloader, observer, savedHrefs } = startObservedDownload([saved, other])
      await waitForDownloads(2)
      await downloader.onCompleted(1)

      await downloader.cancel()
      await downloader.onInterrupted(2, "USER_CANCELED")

      await expectDone({ completed: 1, errors: 0 })
      expect(observer.onEnd).toHaveBeenCalledOnce()
      expect(savedHrefs()).toEqual([saved.href])
    })

    it("reports the date of the revision that was saved", async () => {
      const resource = fileResource({ lastModified: "Mon, 01 Jun 2026 08:00:00 GMT" })
      const savedRevision = "Tue, 02 Jun 2026 08:00:00 GMT"
      mockFetch({
        [resource.href]: {
          url: `${MOODLE}/pluginfile.php/21/mod_resource/content/2/notes.pdf`,
          contentType: "application/pdf",
          lastModified: savedRevision,
        },
      })
      const { downloader, observer } = startObservedDownload([resource])
      await waitForDownloads(1)

      await downloader.onCompleted(1)

      expect(observer.onResourceSaved).toHaveBeenCalledExactlyOnceWith({
        ...resource,
        lastModified: savedRevision,
      })
    })

    it("reports each of two resources with the same address on its own", async () => {
      const { downloader, savedHrefs } = startObservedDownload([saved, { ...saved }])
      await waitForDownloads(2)

      await downloader.onCompleted(1)
      await downloader.onInterrupted(2, "NETWORK_FAILED")

      await expectDone({ completed: 1, errors: 1 })
      expect(savedHrefs()).toEqual([saved.href])
    })

    it("tells the popup about the end only after the observer has dealt with it", async () => {
      let finishEnd!: () => void
      const observer = createDownloadObserver()
      observer.onEnd.mockImplementation(() => new Promise<void>((resolve) => (finishEnd = resolve)))
      const downloader = startDownload([saved], {}, {}, observer)
      await waitForDownloads(1)

      const completion = downloader.onCompleted(1)
      await vi.waitFor(() => expect(observer.onEnd).toHaveBeenCalledOnce())
      expect(lastProgress()).toMatchObject({ isDone: false })
      finishEnd()
      await completion

      await expectDone({ completed: 1, errors: 0 })
    })

    it("still tells the popup about the end when the observer fails", async () => {
      const observer = createDownloadObserver()
      observer.onEnd.mockRejectedValue(new Error("QUOTA_BYTES quota exceeded"))
      const downloader = startDownload([saved], {}, {}, observer)
      await waitForDownloads(1)

      await downloader.onCompleted(1)

      await expectDone({ completed: 1, errors: 0 })
    })
  })
})

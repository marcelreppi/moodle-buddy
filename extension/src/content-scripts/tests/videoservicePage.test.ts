import { parseHTML } from "linkedom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { DownloadMessage, DownloadProgressMessage, Message, VideoScanResultMessage } from "types"

const PAGE = "https://moodle.example.edu/mod/videoservice/view.php/cm/7"
const TIME_TO_OPEN_A_VIDEO_MILLIS = 3000

const videoPages = [1, 2, 3].map((id) => `${PAGE}/video/${id}/view`)

/** The list of videos together with the player, which the real page shows after a click. */
async function openVideoList() {
  const sent: Message[] = []
  let answer!: (message: Partial<Message> & Record<string, unknown>) => Promise<void>
  vi.stubGlobal("chrome", {
    runtime: {
      sendMessage: vi.fn(async (message: Message) => void sent.push(message)),
      onMessage: { addListener: (listener: typeof answer) => (answer = listener) },
    },
    storage: { local: { get: vi.fn(async () => ({ options: defaultExtensionOptions })) } },
  })
  vi.stubGlobal(
    "document",
    parseHTML(`<html><body><div id="region-main">
      ${videoPages.map((href, i) => `<a href="${href}">Video ${i + 1}</a>`).join("")}
      <video src="${PAGE}/mod/videoservice/file.php/1.mp4"></video>
      <a href="${PAGE}/browse">Back</a>
    </div></body></html>`).document
  )
  vi.stubGlobal("location", { href: `${PAGE}/browse` })
  await import("../videoservicePage")

  await answer({ command: COMMANDS.INIT_SCAN })
  const { videoResources } = sent.pop() as VideoScanResultMessage
  const startDownload = () =>
    answer({
      command: COMMANDS.COURSE_CRAWL,
      selectedResources: videoResources,
      options: defaultExtensionOptions,
    })
  const cancel = () => answer({ command: COMMANDS.CANCEL_DOWNLOAD })
  const messagesOf = <T extends Message>(command: T["command"]) =>
    sent.filter((message) => message.command === command) as T[]
  return { startDownload, cancel, messagesOf }
}

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("Downloading from the list of the video service", () => {
  it("hands all videos to the download without saying that they are saved", async () => {
    const { startDownload, messagesOf } = await openVideoList()

    const crawl = startDownload()
    await vi.advanceTimersByTimeAsync(videoPages.length * TIME_TO_OPEN_A_VIDEO_MILLIS)
    await crawl

    const progress = messagesOf<DownloadProgressMessage>(COMMANDS.DOWNLOAD_PROGRESS)
    expect(progress.map(({ completed, isDone }) => [completed, isDone])).toEqual([
      [1, false],
      [2, false],
    ])
    const [download] = messagesOf<DownloadMessage>(COMMANDS.DOWNLOAD)
    expect(download.resources.map((r) => r.href)).toEqual(videoPages)
  })

  it("opens and downloads no further video after a cancel, but does so the next time", async () => {
    const { startDownload, cancel, messagesOf } = await openVideoList()

    const cancelledCrawl = startDownload()
    await vi.advanceTimersByTimeAsync(TIME_TO_OPEN_A_VIDEO_MILLIS)
    await cancel()
    await vi.advanceTimersByTimeAsync(videoPages.length * TIME_TO_OPEN_A_VIDEO_MILLIS)
    await cancelledCrawl
    expect(messagesOf(COMMANDS.DOWNLOAD)).toEqual([])
    expect(messagesOf(COMMANDS.DOWNLOAD_PROGRESS)).toHaveLength(1)

    const crawl = startDownload()
    await vi.advanceTimersByTimeAsync(videoPages.length * TIME_TO_OPEN_A_VIDEO_MILLIS)
    await crawl
    expect(messagesOf(COMMANDS.DOWNLOAD)).toHaveLength(1)
  })

  it("downloads the videos once when the student starts again right after a cancel", async () => {
    const { startDownload, cancel, messagesOf } = await openVideoList()

    const cancelledCrawl = startDownload()
    await vi.advanceTimersByTimeAsync(TIME_TO_OPEN_A_VIDEO_MILLIS / 2)
    await cancel()
    const crawl = startDownload()
    await vi.advanceTimersByTimeAsync((videoPages.length + 1) * TIME_TO_OPEN_A_VIDEO_MILLIS)
    await Promise.all([cancelledCrawl, crawl])

    const downloads = messagesOf<DownloadMessage>(COMMANDS.DOWNLOAD)
    expect(downloads.map((download) => download.resources.length)).toEqual([videoPages.length])
  })
})

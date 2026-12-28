import { parseHTML } from "linkedom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { DownloadMessage, DownloadProgressMessage, Message, VideoScanResultMessage } from "types"

const PAGE = "https://moodle.example.edu/mod/videoservice/view.php/cm/7"
const TIME_TO_OPEN_A_VIDEO_MILLIS = 3000
const TIME_OF_A_SLOW_PLAYER_MILLIS = 7000
const TIME_TO_GIVE_UP_MILLIS = 35_000

const videoPages = [1, 2, 3].map((id) => `${PAGE}/video/${id}/view`)
const getFileOf = (videoPage: string) =>
  `https://moodle.example.edu/mod/videoservice/file.php/${videoPages.indexOf(videoPage)}.mp4`

/** Shows the player after a click on a video. The address changes a moment after going back. */
function imitateNavigation(
  document: Document,
  location: { href: string },
  slowVideo?: { href: string; playerDelay: number }
) {
  const player = document.querySelector("video")!
  const backLink = document.querySelector("a[href$='browse']")!
  const closePlayer = () => {
    player.remove()
    setTimeout(() => {
      const isPlayerClosed = player.parentNode === null
      if (isPlayerClosed) location.href = `${PAGE}/browse`
    }, 10)
  }
  for (const link of document.querySelectorAll<HTMLAnchorElement>("a[href$='view']")) {
    link.addEventListener("click", () => {
      location.href = link.href
      const showPlayer = () => {
        // The DOM of the tests does not connect the property with the attribute
        player.src = getFileOf(link.href)
        player.setAttribute("src", player.src)
        backLink.before(player)
      }
      if (link.href === slowVideo?.href) {
        if (slowVideo.playerDelay !== Infinity) setTimeout(showPlayer, slowVideo.playerDelay)
      } else {
        showPlayer()
      }
    })
  }
  backLink.addEventListener("click", closePlayer)
  player.remove()
}

async function openVideoList(slowVideo?: { href: string; playerDelay: number }) {
  const sent: Message[] = []
  let answer!: (message: Partial<Message> & Record<string, unknown>) => Promise<void>
  vi.stubGlobal("chrome", {
    runtime: {
      sendMessage: vi.fn(async (message: Message) => void sent.push(message)),
      onMessage: { addListener: (listener: typeof answer) => (answer = listener) },
    },
    storage: { local: { get: vi.fn(async () => ({ options: defaultExtensionOptions })) } },
  })
  const { document } = parseHTML(`<html><body><div id="region-main">
      ${videoPages.map((href, i) => `<a href="${href}">Video ${i + 1}</a>`).join("")}
      <video></video>
      <a href="${PAGE}/browse">Back</a>
    </div></body></html>`)
  const location = { href: `${PAGE}/browse` }
  imitateNavigation(document, location, slowVideo)
  vi.stubGlobal("document", document)
  vi.stubGlobal("location", location)
  await import("../videoservicePage")

  await answer({ command: COMMANDS.INIT_SCAN })
  const { videoResources } = sent.pop() as VideoScanResultMessage
  const startDownload = (selectedResources = videoResources) =>
    answer({
      command: COMMANDS.COURSE_CRAWL,
      selectedResources,
      options: defaultExtensionOptions,
    })
  const cancel = () => answer({ command: COMMANDS.CANCEL_DOWNLOAD })
  const messagesOf = <T extends Message>(command: T["command"]) =>
    sent.filter((message) => message.command === command) as T[]
  return { videoResources, startDownload, cancel, messagesOf }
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

  it("downloads the selected videos when the student starts again right after a cancel", async () => {
    const { videoResources, startDownload, cancel, messagesOf } = await openVideoList()

    const cancelledCrawl = startDownload()
    await vi.advanceTimersByTimeAsync(TIME_TO_OPEN_A_VIDEO_MILLIS / 2)
    await cancel()
    const crawl = startDownload(videoResources.slice(0, 2))
    await vi.advanceTimersByTimeAsync((videoPages.length + 1) * TIME_TO_OPEN_A_VIDEO_MILLIS)
    await Promise.all([cancelledCrawl, crawl])

    const downloads = messagesOf<DownloadMessage>(COMMANDS.DOWNLOAD)
    const files = downloads.map(({ resources }) =>
      resources.map((r) => (r as { src?: string }).src)
    )
    expect(files).toEqual([videoPages.slice(0, 2).map(getFileOf)])
  })

  it.each([
    ["appears late", TIME_OF_A_SLOW_PLAYER_MILLIS],
    ["never appears", Infinity],
  ])("downloads the right video after a cancel when the player %s", async (_, playerDelay) => {
    const { videoResources, startDownload, cancel, messagesOf } = await openVideoList({
      href: videoPages[0],
      playerDelay,
    })

    const cancelledCrawl = startDownload()
    await vi.advanceTimersByTimeAsync(TIME_TO_OPEN_A_VIDEO_MILLIS)
    await cancel()
    const crawl = startDownload([videoResources[1]])
    await vi.advanceTimersByTimeAsync(TIME_TO_GIVE_UP_MILLIS + TIME_TO_OPEN_A_VIDEO_MILLIS)
    await Promise.all([cancelledCrawl, crawl])

    const downloads = messagesOf<DownloadMessage>(COMMANDS.DOWNLOAD)
    const files = downloads.map(({ resources }) =>
      resources.map((r) => (r as { src?: string }).src)
    )
    expect(files).toEqual([[getFileOf(videoPages[1])]])
  })
})

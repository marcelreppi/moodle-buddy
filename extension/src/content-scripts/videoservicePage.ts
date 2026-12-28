import {
  DownloadProgressMessage,
  ExtensionOptions,
  CourseCrawlMessage,
  DownloadMessage,
  Message,
  SupportedPage,
  VideoScanResultMessage,
  VideoServiceResource,
} from "types"

import { getQuerySelector, parseCourseNameFromCoursePage } from "@shared/parser"
import { sendLog } from "@shared/helpers"
import { getMoodleDiagnostics } from "@shared/moodleDiagnostics"
import logger from "@shared/logger"
import { COMMANDS } from "@shared/constants"
import { FILE_TYPES } from "@shared/fileTypes"
import { loadOptions } from "@shared/options"

const MAX_WAIT_FOR_CANCELLED_VIDEO_MS = 30_000
const PAGE_TYPE = "videoservice" satisfies SupportedPage

let videoNodes: HTMLAnchorElement[] = []
let videoResources: VideoServiceResource[] = []
// A new download and a cancel both end the run before
let currentRun = 0
let openedVideo: Promise<string> | undefined
let error = false

async function scanForVideos(options: ExtensionOptions) {
  try {
    videoResources = []
    videoNodes = []

    if (location.href.endsWith("view")) {
      const videoURLSelector = getQuerySelector("videoservice", options)
      const videoElement: HTMLVideoElement | null = document.querySelector(videoURLSelector)

      let fileName = ""
      const mainHTML = document.querySelector("#region-main")
      if (mainHTML) {
        const { textContent } = mainHTML
        if (textContent) {
          fileName = textContent
            .split("\n")
            .map((t) => t.trim())
            .filter((t) => {
              return Boolean(t)
            })[0]
        }
      }

      if (videoElement !== null && fileName !== "") {
        const videoResource: VideoServiceResource = {
          href: videoElement.src,
          src: videoElement.src,
          name: fileName,
          section: "",
          isNew: false,
          isUpdated: false,
          type: "videoservice",
          fileType: FILE_TYPES.VIDEO,
          resourceIndex: 1,
          sectionIndex: 1,
        }
        videoResources.push(videoResource)
        return
      }
    }

    if (location.href.endsWith("browse")) {
      const videoServiceURLs =
        document.querySelectorAll<HTMLAnchorElement>("a[href*='videoservice']")

      videoNodes = Array.from(videoServiceURLs)
        .filter((n) => n.href.endsWith("view"))
        .reduce((nodes, current) => {
          const links = nodes.map((n) => n.href)
          if (!links.includes(current.href)) {
            // Every video is linked twice: by its preview image, which has no text, and by its title
            if (current.textContent?.trim()) {
              nodes.push(current)
            }
          }
          return nodes
        }, [] as HTMLAnchorElement[])

      videoNodes.forEach((n, i) => {
        const videoResource: VideoServiceResource = {
          href: n.href,
          src: "",
          name: n.textContent ? n.textContent.trim() : "Unknown Video",
          section: "",
          isNew: false,
          isUpdated: false,
          type: "videoservice",
          fileType: FILE_TYPES.VIDEO,
          resourceIndex: i + 1,
          sectionIndex: 1,
        }
        videoResources.push(videoResource)
      })
    }
  } catch (err) {
    logger.error(err)
    sendLog({ errorMessage: err.message, url: location.href, page: PAGE_TYPE })
    error = true
  }
}

async function getVideoResourceSrc(
  videoResource: VideoServiceResource,
  options: ExtensionOptions,
  isCancelled: () => boolean
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const videoNode = videoNodes.find((n) => n.href === videoResource.href)
    if (videoNode) {
      videoNode?.click()
      const openedAt = Date.now()

      function attemptSrcParsing() {
        const videoURLSelector = getQuerySelector("videoservice", options)
        const videoElement = document.querySelector<HTMLVideoElement>(videoURLSelector)
        const backButton = document.querySelector<HTMLAnchorElement>("a[href$='browse']")

        const isLoading = videoElement === null || backButton === null
        // Its player could still appear and be mistaken for the one of the next video
        const canGiveUp = isCancelled() && Date.now() - openedAt > MAX_WAIT_FOR_CANCELLED_VIDEO_MS
        if (isLoading && !canGiveUp) {
          setTimeout(attemptSrcParsing, 2000)
          return
        }

        backButton?.click()
        resolve(videoElement?.src ?? "")
      }

      setTimeout(attemptSrcParsing, 3000)
    } else {
      reject()
    }
  })
}

chrome.runtime.onMessage.addListener(async (message: Message) => {
  const options = await loadOptions()
  const courseName = parseCourseNameFromCoursePage(document, options)

  const { command } = message
  if (command === COMMANDS.INIT_SCAN) {
    await scanForVideos(options)

    if (error) {
      chrome.runtime.sendMessage({
        command: COMMANDS.ERROR_VIEW,
      } satisfies Message)
      return
    }

    chrome.runtime.sendMessage({
      command: COMMANDS.SCAN_RESULT,
      videoResources,
    } satisfies VideoScanResultMessage)
    return
  }

  if (command === COMMANDS.COURSE_CRAWL) {
    const { options, selectedResources } = message as CourseCrawlMessage

    const id = Date.now().toString()
    currentRun++
    const run = currentRun
    // A cancelled run still has to return to the list first
    await openedVideo?.catch(() => {})
    if (run !== currentRun) return
    try {
      const isListOfVideos = videoNodes.length > 0
      if (!isListOfVideos) {
        // A single video is being diplayed
        await chrome.runtime.sendMessage({
          command: COMMANDS.DOWNLOAD,
          diagnostics: getMoodleDiagnostics(document),
          id,
          courseLink: "",
          courseName,
          courseShortcut: "",
          resources: videoResources,
          options,
        } satisfies DownloadMessage)
      } else {
        // A list of videos is being displayed
        const downloadVideoResources: VideoServiceResource[] = []
        for (let i = 0; i < selectedResources.length; i++) {
          const selectedResource = selectedResources[i]
          const videoResource = videoResources.find((r) => r.href === selectedResource.href)
          if (videoResource) {
            openedVideo = getVideoResourceSrc(
              videoResource,
              options as ExtensionOptions,
              () => run !== currentRun
            )
            videoResource.src = await openedVideo
            if (run !== currentRun) return

            downloadVideoResources.push(videoResource)
            const completed = i + 1
            // Nothing is saved yet, so the popup must not say that everything is done
            if (completed < selectedResources.length) {
              chrome.runtime.sendMessage({
                command: COMMANDS.DOWNLOAD_PROGRESS,
                id,
                courseLink: "",
                courseName,
                completed,
                total: selectedResources.length,
                errors: 0,
                isDone: false,
              } satisfies DownloadProgressMessage)
            }
          }
        }

        chrome.runtime.sendMessage({
          command: COMMANDS.DOWNLOAD,
          diagnostics: getMoodleDiagnostics(document),
          id,
          courseLink: "",
          courseName,
          courseShortcut: "",
          resources: downloadVideoResources,
          options,
        } satisfies DownloadMessage)
      }
    } catch (err) {
      logger.error(err)
      sendLog({ errorMessage: err.message, url: location.href, page: PAGE_TYPE })
      error = true
      chrome.runtime.sendMessage({
        command: COMMANDS.ERROR_VIEW,
      } satisfies Message)
    }
  }

  if (command === COMMANDS.CANCEL_DOWNLOAD) {
    currentRun++
  }
})

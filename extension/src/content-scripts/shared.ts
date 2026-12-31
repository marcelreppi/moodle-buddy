import MoodlePage from "@/models/MoodlePage"
import {
  CourseCrawlMessage,
  DownloadMarkedAsSeenMessage,
  DownloadMessage,
  Message,
  PageScanResultMessage,
  PageUpdateMessage,
} from "@/types"
import { COMMANDS } from "@shared/constants"
import { replaceFilesWithFolderArchives } from "@shared/folderArchive"
import {
  getCourseDownloadId,
  sendLog,
  showUpdatesOnTabBadge,
  updateIconFromPage,
} from "@shared/helpers"
import { getMoodleDiagnostics } from "@shared/moodleDiagnostics"
import logger from "@shared/logger"

function sendScanResults(page: MoodlePage) {
  chrome.runtime.sendMessage({
    command: COMMANDS.SCAN_RESULT,
    courseLink: page.link,
    resources: page.resources,
    activities: page.activities,
  } satisfies PageScanResultMessage)
}

/** Tells an open popup how the items are announced now that a download has ended. */
function sendPageUpdate(page: MoodlePage) {
  chrome.runtime.sendMessage({
    command: COMMANDS.PAGE_UPDATE,
    courseLink: page.link,
    resources: page.resources,
    activities: page.activities,
  } satisfies PageUpdateMessage)
}

/**
 * Scans a Moodle page and answers the popup's commands for it: sending
 * scan results, marking files as seen and downloading selected files.
 */
function initMoodlePage(page: MoodlePage) {
  let initialScanCompleted = false

  page
    .scan()
    .then(() => {
      updateIconFromPage(page)

      initialScanCompleted = true
      sendScanResults(page)
    })
    .catch((err) => {
      logger.error(err)
      sendLog({ errorMessage: err.message, url: location.href, page: page.pageType })
      chrome.runtime.sendMessage({
        command: COMMANDS.ERROR_VIEW,
      } satisfies Message)
    })

  chrome.runtime.onMessage.addListener(async (message: Message) => {
    const { command } = message

    if (command === COMMANDS.INIT_SCAN) {
      if (initialScanCompleted) {
        sendScanResults(page)
      }
      return
    }

    if (command === COMMANDS.MARK_AS_SEEN) {
      await page.updateStoredResources()
      await page.updateStoredActivities()
      await page.scan()
      updateIconFromPage(page)
      return
    }

    if (command === COMMANDS.UPDATE_ACTIVITIES) {
      await page.updateStoredActivities()
      await page.scan()
      updateIconFromPage(page)
      return
    }

    if (command === COMMANDS.COURSE_CRAWL) {
      const { options, selectedResources } = message as CourseCrawlMessage

      chrome.runtime.sendMessage({
        command: COMMANDS.DOWNLOAD,
        diagnostics: getMoodleDiagnostics(page.HTMLDocument),
        id: getCourseDownloadId(command, page),
        courseName: page.name,
        courseShortcut: page.shortcut,
        courseLink: page.link,
        resources: replaceFilesWithFolderArchives(page.resources, selectedResources),
        options,
        seenAfterDownload: {
          items: { resources: page.resources, activities: page.activities },
          seenActivityHrefs: [],
        },
      } satisfies DownloadMessage)
      return
    }

    if (command === COMMANDS.DOWNLOAD_MARKED_AS_SEEN) {
      const { pageLink, seenResources } = message as DownloadMarkedAsSeenMessage
      const isDownloadOfThisPage = pageLink === page.link
      if (isDownloadOfThisPage) {
        await page.showSeenAfterDownload(seenResources)
        updateIconFromPage(page)
        sendPageUpdate(page)
      }
      return
    }

    if (command === COMMANDS.ENSURE_CORRECT_BADGE) {
      showUpdatesOnTabBadge([page])
    }
  })
}

export { initMoodlePage }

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
import { getCourseDownloadId, sendLog, showUpdatesOnTabBadge } from "@shared/helpers"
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
  let isScanned = false
  let isScanning = false

  async function scanPage() {
    isScanning = true
    try {
      await page.scan()
      isScanned = true
      showUpdatesOnTabBadge([page])
      sendScanResults(page)
    } catch (err) {
      logger.error(err)
      sendLog({ errorMessage: err.message, url: location.href, page: page.pageType })
      chrome.runtime.sendMessage({
        command: COMMANDS.ERROR_VIEW,
      } satisfies Message)
    } finally {
      isScanning = false
    }
  }

  scanPage()

  chrome.runtime.onMessage.addListener(async (message: Message) => {
    const { command } = message

    if (command === COMMANDS.INIT_SCAN) {
      if (isScanned) {
        sendScanResults(page)
      } else if (!isScanning) {
        // The first scan failed, e.g. because the browser had put the page aside
        await scanPage()
      }
      return
    }

    if (command === COMMANDS.MARK_AS_SEEN) {
      await page.updateStoredResources()
      await page.updateStoredActivities()
      await page.scan()
      showUpdatesOnTabBadge([page])
      return
    }

    if (command === COMMANDS.UPDATE_ACTIVITIES) {
      await page.updateStoredActivities()
      await page.scan()
      showUpdatesOnTabBadge([page])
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
          detectFileUpdates: page.options.detectFileUpdates,
        },
      } satisfies DownloadMessage)
      return
    }

    if (command === COMMANDS.DOWNLOAD_MARKED_AS_SEEN) {
      const { pageLink } = message as DownloadMarkedAsSeenMessage
      const isDownloadOfThisPage = pageLink === page.link
      if (isDownloadOfThisPage) {
        await page.showStoredTracking()
        showUpdatesOnTabBadge([page])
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

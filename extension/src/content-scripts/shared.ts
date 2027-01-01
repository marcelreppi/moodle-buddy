import { clearUpdates } from "@shared/resourceHelpers"
import MoodlePage from "@/models/MoodlePage"
import {
  CourseCrawlMessage,
  DownloadFinishedMessage,
  DownloadMessage,
  Message,
  PageScanResultMessage,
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

function sendErrorView() {
  chrome.runtime.sendMessage({
    command: COMMANDS.ERROR_VIEW,
  } satisfies Message)
}

/**
 * Scans a Moodle page and answers the popup's commands for it: sending
 * scan results, marking files as seen and downloading selected files.
 */
function initMoodlePage(page: MoodlePage) {
  let initialScanCompleted = false
  let hasScanError = false

  page
    .scan()
    .then(() => {
      updateIconFromPage(page)

      initialScanCompleted = true
      sendScanResults(page)
    })
    .catch((err) => {
      hasScanError = true
      logger.error(err)
      sendLog({ errorMessage: err.message, url: location.href, page: page.pageType })
      sendErrorView()
    })

  chrome.runtime.onMessage.addListener(async (message: Message) => {
    const { command } = message

    if (command === COMMANDS.INIT_SCAN) {
      if (hasScanError) {
        sendErrorView()
        return
      }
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
      clearUpdates(page.activities)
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
        listedResources: page.resources,
        resources: replaceFilesWithFolderArchives(page.resources, selectedResources),
        options,
      } satisfies DownloadMessage)
    }

    if (command === COMMANDS.DOWNLOAD_FINISHED) {
      const { courseLink, savedHrefs } = message as DownloadFinishedMessage
      if (courseLink !== page.link) return
      clearUpdates(page.resources, savedHrefs)
      showUpdatesOnTabBadge([page])
      chrome.runtime.sendMessage(message)
    }

    if (command === COMMANDS.ENSURE_CORRECT_BADGE) {
      showUpdatesOnTabBadge([page])
    }
  })
}

export { initMoodlePage }

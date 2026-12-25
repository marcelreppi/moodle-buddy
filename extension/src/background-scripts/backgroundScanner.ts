import {
  CheckBackgroundScanMessage,
  BackgroundCourseScanMessage,
  BackgroundCourseScanResultMessage,
  ExtensionOptions,
  ExtensionStorage,
  Message,
} from "types"
import logger from "@shared/logger"
import { isLoginPage } from "@shared/loginPage"
import { setBadgeText } from "./helpers"
import { COMMANDS } from "@shared/constants"
import { LOGIN_REQUIRED_BADGE_TEXT, getUpdatesBadgeText } from "@shared/badge"

const SLEEP_DURATION = 1000
const MAX_RETRIES = 100

let courseUpdates: Record<string, number> = {}
let isScanRunning = false

async function isBackgroundScanningEnabled(): Promise<boolean> {
  const { options } = (await chrome.storage.local.get("options")) as ExtensionStorage
  return options.enableBackgroundScanning
}

async function warnAboutRequiredLogin() {
  // The option may have been switched off while the scan was running
  if (!(await isBackgroundScanningEnabled())) return

  await chrome.storage.local.set({
    backgroundScanNeedsLogin: true,
  } satisfies Partial<ExtensionStorage>)
  await setBadgeText(LOGIN_REQUIRED_BADGE_TEXT)
}

async function removeLoginWarning() {
  const { nUpdates, backgroundScanNeedsLogin } = (await chrome.storage.local.get([
    "nUpdates",
    "backgroundScanNeedsLogin",
  ])) as ExtensionStorage
  if (!backgroundScanNeedsLogin) return

  await chrome.storage.local.set({
    backgroundScanNeedsLogin: false,
  } satisfies Partial<ExtensionStorage>)
  await setBadgeText(getUpdatesBadgeText(nUpdates))
}

async function backgroundScan() {
  if (isScanRunning) {
    logger.debug("[MoodleBuddy] Background scan is already running")
    return
  }

  isScanRunning = true
  try {
    await scanOverviewCourses()
  } finally {
    isScanRunning = false
  }
}

async function scanOverviewCourses() {
  logger.debug("[MoodleBuddy] Background scan start")
  courseUpdates = {}
  const { overviewCourseLinks } = (await chrome.storage.local.get(
    "overviewCourseLinks"
  )) as ExtensionStorage

  for (const courseLink of overviewCourseLinks) {
    const res = await fetch(courseLink)

    if (isLoginPage(res.url, courseLink)) {
      logger.debug("Moodle Buddy background scan error: Not logged in")
      await warnAboutRequiredLogin()
      return
    }

    // Moodle sometimes answers a course with another page, e.g. the one to enrol again
    const isCoursePage = res.ok && res.url === courseLink
    if (!isCoursePage) {
      logger.debug(`Skipping course ${courseLink} because it led to ${res.url}`)
      continue
    }

    const resBody = await res.text()

    const [activeTab] = await chrome.tabs.query({ active: true })
    if (activeTab?.id) {
      // Init with -1 and update later when course was scanned on content script
      courseUpdates[courseLink] = -1
      logger.debug(`Sending course html to content script for course ${courseLink}`)
      chrome.tabs.sendMessage(activeTab.id, {
        command: COMMANDS.BG_COURSE_SCAN,
        href: courseLink,
        html: resBody,
      } satisfies BackgroundCourseScanMessage)
    }
  }

  const hasScannedCourses = Object.keys(courseUpdates).length > 0
  if (!hasScannedCourses) {
    logger.debug("[MoodleBuddy] Background scan end without a course that could be scanned")
    return
  }

  logger.debug(`Wait for scan results to come in`)
  let tryNumber = 0
  let allCoursesHaveBeenUpdated = false
  while (!allCoursesHaveBeenUpdated) {
    if (tryNumber === MAX_RETRIES) {
      const missingCourses = Object.keys(courseUpdates).filter((link) => courseUpdates[link] < 0)
      missingCourses.forEach((link) => delete courseUpdates[link])
      logger.debug(
        { missingCourses, remainingCourseUpdates: courseUpdates },
        `Did not receive course updates for ${missingCourses.length} in time. Ignoring them and process the remaining ${overviewCourseLinks.length - missingCourses.length} courses.`
      )
      break
    }

    allCoursesHaveBeenUpdated = Object.values(courseUpdates).every((x) => x >= 0)
    await new Promise((res) => setTimeout(res, SLEEP_DURATION))
    tryNumber++
  }

  logger.debug("[MoodleBuddy] Background scan end")

  const nUpdates = Object.values(courseUpdates).reduce((sum, current) => sum + current, 0)

  await chrome.storage.local.set({
    nUpdates,
    backgroundScanNeedsLogin: false,
  } satisfies Partial<ExtensionStorage>)

  logger.debug(`Found total of ${nUpdates} updates`)

  setBadgeText(getUpdatesBadgeText(nUpdates))
}

async function checkTriggerBackgroundScan(isSupportedMoodlePage: boolean) {
  logger.debug("Checking if to trigger background scan")
  const { options, lastBackgroundScanMillis, backgroundScanNeedsLogin } =
    (await chrome.storage.local.get([
      "options",
      "lastBackgroundScanMillis",
      "backgroundScanNeedsLogin",
    ])) as ExtensionStorage

  const scanIntervalMillis = 1000 * 60 * options.backgroundScanInterval
  const nowMillis = Date.now()
  const diffBetweenScans = nowMillis - lastBackgroundScanMillis
  const isScanDue = diffBetweenScans > scanIntervalMillis
  // A supported Moodle page only shows to a logged in student, so the warning can be rechecked
  const canRecheckLogin = Boolean(backgroundScanNeedsLogin) && isSupportedMoodlePage
  const shouldTriggerScan = options.enableBackgroundScanning && (isScanDue || canRecheckLogin)

  logger.debug(
    {
      enabled: options.enableBackgroundScanning,
      scanIntervalMillis,
      diffBetweenScansMillis: diffBetweenScans,
    },
    `Scan conditions`
  )
  if (!shouldTriggerScan) {
    logger.debug("Did not trigger background scan")
    return
  }

  await backgroundScan()
  await chrome.storage.local.set({
    lastBackgroundScanMillis: nowMillis,
  } as ExtensionStorage)
  logger.debug(`Updated background scan timestamp to ${nowMillis}`)
}

const LOCAL_STORAGE_AREA = "local"

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  const haveOptionsChanged = areaName === LOCAL_STORAGE_AREA && changes.options !== undefined
  if (!haveOptionsChanged) return

  const { enableBackgroundScanning } = changes.options.newValue as ExtensionOptions
  if (!enableBackgroundScanning) {
    await removeLoginWarning()
  }
})

chrome.runtime.onMessage.addListener(
  async (message: Message, sender: chrome.runtime.MessageSender) => {
    const { command } = message
    switch (command) {
      case COMMANDS.CHECK_BACKGROUND_SCAN:
        const { isSupportedMoodlePage } = message as CheckBackgroundScanMessage
        checkTriggerBackgroundScan(isSupportedMoodlePage)
        break
      case COMMANDS.BACKGROUND_SCAN:
        backgroundScan()
        break
      case COMMANDS.BG_COURSE_SCAN_RESULT:
        logger.debug(message.command)
        const { href, nUpdates } = message as BackgroundCourseScanResultMessage
        courseUpdates[href] = nUpdates
        break
      default:
        break
    }
  }
)

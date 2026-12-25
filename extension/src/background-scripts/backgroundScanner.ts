import type {
  CheckBackgroundScanMessage,
  BackgroundCourseScanMessage,
  BackgroundCourseScanResultMessage,
  ExtensionStorage,
  Message,
} from "types"
import logger from "@shared/logger"
import { isLoginPage } from "@shared/loginPage"
import { COMMANDS } from "@shared/constants"
import { LOGIN_REQUIRED_BADGE_TEXT, getUpdatesBadgeText } from "@shared/badge"
import { setBadgeText } from "./helpers"

const MILLISECONDS_PER_MINUTE = 60_000
const RESULT_POLL_INTERVAL_MS = 1000
const MAX_RESULT_POLLS = 100

const courseUpdates = new Map<string, number | undefined>()
let activeScan: AbortController | undefined

export async function stopBackgroundScanning(): Promise<void> {
  activeScan?.abort()
  const { nUpdates, backgroundScanNeedsLogin } = (await chrome.storage.local.get([
    "nUpdates",
    "backgroundScanNeedsLogin",
  ])) as Pick<ExtensionStorage, "nUpdates" | "backgroundScanNeedsLogin">
  if (backgroundScanNeedsLogin) {
    await showUpdateCount(nUpdates)
  }
}

async function showUpdateCount(nUpdates: number): Promise<void> {
  await chrome.storage.local.set({
    nUpdates,
    backgroundScanNeedsLogin: false,
  } satisfies Partial<ExtensionStorage>)
  await setBadgeText(getUpdatesBadgeText(nUpdates))
}

async function warnAboutRequiredLogin(signal: AbortSignal): Promise<void> {
  await chrome.storage.local.set({
    backgroundScanNeedsLogin: true,
  } satisfies Partial<ExtensionStorage>)
  if (!signal.aborted) {
    await setBadgeText(LOGIN_REQUIRED_BADGE_TEXT)
  }
}

async function requestCourseScan(href: string, html: string, signal: AbortSignal): Promise<void> {
  const [activeTab] = await chrome.tabs.query({ active: true })
  if (!activeTab?.id || signal.aborted) return

  courseUpdates.set(href, undefined)
  await chrome.tabs.sendMessage(activeTab.id, {
    command: COMMANDS.BG_COURSE_SCAN,
    href,
    html,
  } satisfies BackgroundCourseScanMessage)
}

async function getUpdateCount(signal: AbortSignal): Promise<number | undefined> {
  for (let poll = 0; poll < MAX_RESULT_POLLS; poll++) {
    if (signal.aborted) return
    if (![...courseUpdates.values()].includes(undefined)) break
    await new Promise((resolve) => setTimeout(resolve, RESULT_POLL_INTERVAL_MS))
  }

  const counts = [...courseUpdates.values()].filter((count) => count !== undefined)
  if (counts.length === 0) return
  return counts.reduce((sum, count) => sum + count, 0)
}

async function scanOverviewCourses(links: string[], signal: AbortSignal): Promise<void> {
  for (const link of links) {
    const response = await fetch(link, { signal })
    if (signal.aborted) return

    if (isLoginPage(response.url, link)) {
      await warnAboutRequiredLogin(signal)
      return
    }

    const isCoursePage = response.ok && response.url === link
    if (isCoursePage) {
      await requestCourseScan(link, await response.text(), signal)
    }
  }

  const nUpdates = await getUpdateCount(signal)
  if (!signal.aborted && nUpdates !== undefined) {
    await showUpdateCount(nUpdates)
  }
}

type ScanTrigger = CheckBackgroundScanMessage | { command: typeof COMMANDS.BACKGROUND_SCAN }
type ScanSettings = Pick<
  ExtensionStorage,
  "options" | "lastBackgroundScanMillis" | "backgroundScanNeedsLogin" | "overviewCourseLinks"
>

function shouldStartScan(trigger: ScanTrigger, settings: ScanSettings): boolean {
  const { options, lastBackgroundScanMillis, backgroundScanNeedsLogin } = settings
  if (!options?.enableBackgroundScanning || activeScan) return false
  if (trigger.command === COMMANDS.BACKGROUND_SCAN) return true

  const intervalMillis = MILLISECONDS_PER_MINUTE * options.backgroundScanInterval
  const isScanDue = Date.now() - lastBackgroundScanMillis > intervalMillis
  const canRecheckLogin = Boolean(backgroundScanNeedsLogin) && trigger.isSupportedMoodlePage
  return isScanDue || canRecheckLogin
}

async function startBackgroundScan(trigger: ScanTrigger): Promise<void> {
  const settings = (await chrome.storage.local.get([
    "options",
    "lastBackgroundScanMillis",
    "backgroundScanNeedsLogin",
    "overviewCourseLinks",
  ])) as ScanSettings
  if (!shouldStartScan(trigger, settings)) return

  activeScan = new AbortController()
  const startedAt = Date.now()
  try {
    await scanOverviewCourses(settings.overviewCourseLinks, activeScan.signal)
  } catch (error) {
    if (!activeScan.signal.aborted) {
      logger.debug({ error }, "Could not finish background scan")
    }
  } finally {
    courseUpdates.clear()
    activeScan = undefined
    await chrome.storage.local.set({
      lastBackgroundScanMillis: startedAt,
    } satisfies Partial<ExtensionStorage>)
  }
}

chrome.runtime.onMessage.addListener((message: Message) => {
  switch (message.command) {
    case COMMANDS.CHECK_BACKGROUND_SCAN:
    case COMMANDS.BACKGROUND_SCAN:
      void startBackgroundScan(message as ScanTrigger)
      break
    case COMMANDS.BG_COURSE_SCAN_RESULT:
      const { href, nUpdates } = message as BackgroundCourseScanResultMessage
      if (courseUpdates.has(href)) {
        courseUpdates.set(href, nUpdates)
      }
  }
})

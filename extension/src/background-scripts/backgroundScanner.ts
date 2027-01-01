import type {
  CheckBackgroundScanMessage,
  BackgroundCourseScanMessage,
  BackgroundCourseScanResultMessage,
  ExtensionStorage,
  Message,
  ScriptName,
  UpdateCountByCourseLink,
} from "types"
import { addDevLogEntry } from "@shared/devLog"
import { isLoggedInPage, isLoggedOutPage, isLoginPage } from "@shared/loginPage"
import { COMMANDS } from "@shared/constants"
import { loadOptions } from "@shared/options"
import { parseURL } from "@shared/url"
import { LOGIN_REQUIRED_BADGE_TEXT, getUpdatesBadgeText } from "@shared/badge"
import { storeUpdateCounts } from "@shared/updateCounts"
import { setBadgeText } from "./helpers"

const MILLISECONDS_PER_MINUTE = 60_000
const MAX_WAIT_FOR_SCANS_MS = 100_000
const WEB_PAGE_URL_PATTERNS = ["http://*/*", "https://*/*"]
const BACKGROUND_SCANNER_SCRIPT_NAME: ScriptName = "backgroundScanner"
const BACKGROUND_SCANNER_SCRIPT = `content-scripts/${BACKGROUND_SCANNER_SCRIPT_NAME}.js`

let activeScan: AbortController | undefined

function getShortLink(link: string): string {
  const url = parseURL(link)
  return url ? `${url.pathname}${url.search}` : link
}

export function stopBackgroundScanning(): void {
  if (activeScan) {
    activeScan.abort()
    void addDevLogEntry("Stopped the scan because background scanning was switched off")
  }
}

export async function removeLoginWarning(): Promise<void> {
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
    backgroundScanNeedsLogin: false,
  } satisfies Partial<ExtensionStorage>)
  await setBadgeText(getUpdatesBadgeText(nUpdates))
}

async function warnAboutRequiredLogin(signal: AbortSignal): Promise<void> {
  const { warnAboutMissingLogin } = await loadOptions()
  if (!warnAboutMissingLogin) {
    void addDevLogEntry("Not showing the login warning because it is switched off")
    return
  }

  await chrome.storage.local.set({
    backgroundScanNeedsLogin: true,
  } satisfies Partial<ExtensionStorage>)
  if (!signal.aborted) {
    await setBadgeText(LOGIN_REQUIRED_BADGE_TEXT)
  }
}

async function getWebPageTabIds(): Promise<number[]> {
  const tabs = await chrome.tabs.query({ url: WEB_PAGE_URL_PATTERNS, discarded: false })
  const activeTabs = tabs.filter((tab) => tab.active)
  const inactiveTabs = tabs.filter((tab) => !tab.active)
  return [...activeTabs, ...inactiveTabs]
    .map((tab) => tab.id)
    .filter((tabId) => tabId !== undefined)
}

function injectBackgroundScanner(tabId: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) {
    return Promise.resolve(false)
  }

  return new Promise((resolve) => {
    const finish = (isInjected: boolean) => {
      signal.removeEventListener("abort", onAbort)
      resolve(isInjected)
    }
    const onAbort = () => finish(false)
    signal.addEventListener("abort", onAbort, { once: true })

    try {
      chrome.scripting
        .executeScript({
          target: { tabId },
          files: [BACKGROUND_SCANNER_SCRIPT],
        })
        .then(
          () => finish(true),
          () => finish(false)
        )
    } catch {
      finish(false)
    }
  })
}

function connectAndScanCourseInTab(
  tabId: number,
  message: BackgroundCourseScanMessage,
  signal: AbortSignal
): Promise<BackgroundCourseScanResultMessage | undefined> {
  return new Promise((resolve) => {
    const port = chrome.tabs.connect(tabId, { name: COMMANDS.BG_COURSE_SCAN })
    const onAbort = () => {
      port.disconnect()
      resolve(undefined)
    }
    const finish = (result: BackgroundCourseScanResultMessage | undefined) => {
      signal.removeEventListener("abort", onAbort)
      resolve(result)
    }
    port.onMessage.addListener((result: BackgroundCourseScanResultMessage) => finish(result))
    port.onDisconnect.addListener(() => {
      // The browser reports an error that nobody has read
      void chrome.runtime.lastError
      finish(undefined)
    })
    signal.addEventListener("abort", onAbort, { once: true })
    port.postMessage(message)
  })
}

/**
 * Injects the background scanner content script into a tab and lets it read a course.
 * Returns undefined when injection fails, the scan is aborted, or the connection ends without an answer.
 */
async function scanCourseInTab(
  tabId: number,
  message: BackgroundCourseScanMessage,
  signal: AbortSignal
): Promise<BackgroundCourseScanResultMessage | undefined> {
  const isInjected = await injectBackgroundScanner(tabId, signal)
  if (!isInjected || signal.aborted) {
    return undefined
  }
  return connectAndScanCourseInTab(tabId, message, signal)
}

async function scanCourse(
  href: string,
  html: string,
  updateCounts: UpdateCountByCourseLink,
  signal: AbortSignal
): Promise<void> {
  const message: BackgroundCourseScanMessage = { command: COMMANDS.BG_COURSE_SCAN, href, html }
  for (const tabId of await getWebPageTabIds()) {
    if (signal.aborted) return
    const result = await scanCourseInTab(tabId, message, signal)
    if (result) {
      updateCounts[href] = result.nUpdates
      void addDevLogEntry(`${getShortLink(href)}: scanned, updates: ${result.nUpdates}`)
      return
    }
  }

  if (signal.aborted) return
  void addDevLogEntry(`${getShortLink(href)}: skipped, no open web page could read it`)
}

/** A tab that the browser has frozen neither answers nor ends the connection. */
async function waitForScans(scans: Promise<void>[]): Promise<void> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  const end = new Promise<void>((resolve) => {
    timeout = setTimeout(resolve, MAX_WAIT_FOR_SCANS_MS)
  })
  await Promise.race([Promise.all(scans), end])
  clearTimeout(timeout)
}

function getMissingLoginReason(
  link: string,
  responseURL: string,
  html: string
): string | undefined {
  if (isLoggedInPage(html)) return undefined
  if (isLoginPage(responseURL, link)) return "Moodle redirected to its login page"
  if (isLoggedOutPage(html)) return "Moodle shows it to a visitor who is not logged in"
  return undefined
}

async function scanOverviewCourses(links: string[], signal: AbortSignal): Promise<void> {
  const updateCounts: UpdateCountByCourseLink = {}
  const scans: Promise<void>[] = []
  for (const link of links) {
    const response = await fetch(link, { signal })
    const html = await response.text()
    if (signal.aborted) return

    const missingLoginReason = getMissingLoginReason(link, response.url, html)
    if (missingLoginReason) {
      void addDevLogEntry(`${getShortLink(link)}: ${missingLoginReason}`)
      await warnAboutRequiredLogin(signal)
      return
    }

    const isCoursePage = response.ok && response.url === link
    if (isCoursePage) {
      scans.push(scanCourse(link, html, updateCounts, signal))
    } else {
      void addDevLogEntry(
        `${getShortLink(link)}: skipped, got status ${response.status} from ${response.url}`
      )
    }
  }

  await waitForScans(scans)
  if (signal.aborted) return
  if (Object.keys(updateCounts).length === 0) {
    void addDevLogEntry("Scan finished without a course that could be read")
    await removeLoginWarning()
    return
  }
  const nUpdates = await storeUpdateCounts(updateCounts)
  await showUpdateCount(nUpdates)
  void addDevLogEntry(`Scan finished, updates in total: ${nUpdates}`)
}

type ScanTrigger = CheckBackgroundScanMessage | { command: typeof COMMANDS.BACKGROUND_SCAN }
type ScanSettings = Pick<
  ExtensionStorage,
  "options" | "lastBackgroundScanMillis" | "backgroundScanNeedsLogin" | "overviewCourseLinks"
>

function getScanObstacle({ options }: ScanSettings): string | undefined {
  if (!options?.enableBackgroundScanning) return "background scanning is switched off"
  if (activeScan) return "a scan is already running"
  return undefined
}

function shouldStartScan(trigger: ScanTrigger, settings: ScanSettings): boolean {
  const { options, lastBackgroundScanMillis, backgroundScanNeedsLogin } = settings
  const isRequestedByButton = trigger.command === COMMANDS.BACKGROUND_SCAN
  const obstacle = getScanObstacle(settings)
  if (obstacle) {
    if (isRequestedByButton) {
      void addDevLogEntry(`Did not start a scan because ${obstacle}`)
    }
    return false
  }
  if (isRequestedByButton) return true

  const intervalMillis = MILLISECONDS_PER_MINUTE * options.backgroundScanInterval
  const isScanDue = Date.now() - lastBackgroundScanMillis > intervalMillis
  const canRecheckLogin = Boolean(backgroundScanNeedsLogin) && trigger.isLoggedInToMoodle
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
  const { overviewCourseLinks } = settings
  void addDevLogEntry(`Scan started, courses to scan: ${overviewCourseLinks.length}`)
  if (overviewCourseLinks.length === 0) {
    void addDevLogEntry("No courses known yet. Open your Moodle dashboard to find them")
  }
  try {
    // Stored before the scan: the browser may end the service worker while Moodle is slow, and
    // the next page must not start all over again
    await chrome.storage.local.set({
      lastBackgroundScanMillis: startedAt,
    } satisfies Partial<ExtensionStorage>)
    await scanOverviewCourses(overviewCourseLinks, activeScan.signal)
  } catch (error) {
    if (!activeScan.signal.aborted) {
      void addDevLogEntry(`Scan failed: ${error}`)
    }
  } finally {
    // A tab that has not answered yet must not read an outdated page later
    activeScan.abort()
    activeScan = undefined
  }
}

chrome.runtime.onMessage.addListener((message: Message) => {
  switch (message.command) {
    case COMMANDS.CHECK_BACKGROUND_SCAN:
    case COMMANDS.BACKGROUND_SCAN:
      void startBackgroundScan(message as ScanTrigger)
      break
  }
})

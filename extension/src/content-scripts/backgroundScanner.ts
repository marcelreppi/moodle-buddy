import { BackgroundCourseScanMessage, BackgroundCourseScanResultMessage } from "@types"
import CoursePage from "../models/CoursePage"
import { COMMANDS } from "@shared/constants"
import { loadOptions } from "@shared/options"

const HTML_MIME_TYPE = "text/html"
const SCANNER_LISTENER_REGISTERED_KEY = Symbol.for("moodleBuddy.backgroundScannerRegistered")

type ScannerGlobal = typeof globalThis & {
  [SCANNER_LISTENER_REGISTERED_KEY]?: boolean
}

function handleCourseScanPort(port: chrome.runtime.Port): void {
  if (port.name !== COMMANDS.BG_COURSE_SCAN) return

  port.onMessage.addListener(async ({ href, html }: BackgroundCourseScanMessage) => {
    try {
      const document = new DOMParser().parseFromString(html, HTML_MIME_TYPE)
      const options = await loadOptions()
      const course = new CoursePage(href, document, options)
      await course.scan()

      port.postMessage({
        command: COMMANDS.BG_COURSE_SCAN_RESULT,
        nUpdates: course.getNumberOfUpdates(),
      } satisfies BackgroundCourseScanResultMessage)
    } finally {
      port.disconnect()
    }
  })
}

function registerBackgroundScannerListener(): void {
  const scannerGlobal = globalThis as ScannerGlobal
  if (scannerGlobal[SCANNER_LISTENER_REGISTERED_KEY]) {
    return
  }

  chrome.runtime.onConnect.addListener(handleCourseScanPort)
  scannerGlobal[SCANNER_LISTENER_REGISTERED_KEY] = true
}

registerBackgroundScannerListener()

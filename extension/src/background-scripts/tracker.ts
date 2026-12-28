import {
  ExtensionStorage,
  AdditionalPayloadData,
  DownloadPayloadData,
  EventPayloadData,
  ExtensionOptions,
  FeedbackPayloadData,
  LogPayloadData,
  PagePayloadData,
  Payload,
} from "types"

import { isFirefox, getActiveTab, isDev } from "@shared/helpers"
import {
  USAGE_DATA_CHOICE,
  getUsageDataChoice,
  isBrowserIdAllowed,
  isFirefoxExtension,
} from "@shared/firefoxDataConsent"
import logger from "@shared/logger"
import { countPageSample } from "@shared/pageSamples"
import { toTechnicalEvent, toTechnicalLog } from "./technicalPayload"

const FEEDBACK_PATH = "/feedback"

async function isSendingAllowedInFirefox(path: string): Promise<boolean> {
  // The user sends feedback on purpose with the contact form
  if (path === FEEDBACK_PATH) return true
  return (await getUsageDataChoice()) !== USAGE_DATA_CHOICE.NOTHING
}

function isSendingAllowedByOptions(
  path: string,
  payload: AdditionalPayloadData,
  options: ExtensionOptions
): boolean {
  if (!options.disableInteractionTracking) return true

  if (path === "/event") {
    const eventExceptions = ["install", "update"]
    return eventExceptions.includes((payload as EventPayloadData).event)
  }

  // Feedback and logs are always sent
  const pathExceptions = [FEEDBACK_PATH, "/log"]
  return pathExceptions.includes(path)
}

/** Returns whether the user allows to send the data. */
async function sendToLambda(path: string, payload: AdditionalPayloadData): Promise<boolean> {
  const { options, browserId } = (await chrome.storage.local.get([
    "options",
    "browserId",
  ])) as ExtensionStorage

  const isSendingAllowed = isFirefoxExtension()
    ? await isSendingAllowedInFirefox(path)
    : isSendingAllowedByOptions(path, payload, options)
  if (!isSendingAllowed) return false

  const requestBody: Payload = {
    ...payload,
    browser: isFirefox ? "firefox" : "chrome",
    browserId: (await isBrowserIdAllowed()) ? browserId : undefined,
    dev: isDev,
    version: chrome.runtime.getManifest().version,
  }

  logger.debug(requestBody)

  if (process.env.API_URL) {
    try {
      fetch(`${process.env.API_URL}${path}`, {
        method: "POST",
        headers: {
          "User-Agent": navigator.userAgent,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      })
    } catch (error) {
      logger.error(error)
      setTimeout(() => {
        sendLog({ errorMessage: error.message })
      }, 5000)
    }
  }
  return true
}

export async function sendEvent(
  event: string,
  saveURL: boolean,
  eventData: Record<string, unknown> = {}
): Promise<void> {
  let url = ""
  if (saveURL) {
    const activeTab = await getActiveTab()
    url = activeTab?.url || ""
  }

  const payload: EventPayloadData = { event, url, eventData }
  await sendToLambda("/event", isFirefoxExtension() ? toTechnicalEvent(payload) : payload)
}

export async function sendDownloadData(data: DownloadPayloadData): Promise<void> {
  sendToLambda("/download", data)
}

export async function sendPageData(payload: PagePayloadData, structureKey?: string): Promise<void> {
  if (isDev || isFirefoxExtension()) return

  const isSent = await sendToLambda("/page", payload)
  if (isSent && structureKey !== undefined) {
    await countPageSample(structureKey)
  }
}

export async function sendFeedback(payload: FeedbackPayloadData): Promise<void> {
  sendEvent("feedback", false)
  sendToLambda(FEEDBACK_PATH, payload)
}

export async function sendLog(payload: LogPayloadData): Promise<void> {
  const { errorMessage } = payload

  const skipMessages = [
    // A request that could not be made (offline, page closed, ...), in the wording of
    // Chrome, Firefox and WebKit
    "Failed to fetch",
    "NetworkError when attempting to fetch resource.",
    "Load failed",
    "Download canceled by the user",
    "QUOTA_BYTES quota exceeded",
  ]
  if (errorMessage && skipMessages.includes(errorMessage)) {
    return
  }

  sendToLambda("/log", isFirefoxExtension() ? toTechnicalLog(payload) : payload)
}

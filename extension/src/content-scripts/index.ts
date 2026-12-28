import { COMMANDS } from "@shared/constants"
import { isDev, sendEvent, sendPageSample } from "@shared/helpers"
import logger from "@shared/logger"
import { isLoggedOutPage } from "@shared/loginPage"
import { CheckBackgroundScanMessage, ExtensionStorage, Message, StateMessage } from "@types"
import "./backgroundScanner"
import { detectPage, initIconAndBadge } from "./detector"

logger.debug({ env: process.env.NODE_ENV, isDev: isDev })

const page = detectPage()

const PASSWORD_FIELD = "input[type='password']"

async function initIconBeforeBackgroundScan() {
  // The badge of a scan that finishes quickly must not be replaced with the stored one
  await initIconAndBadge(page)

  // Moodle redirects a logged-out course request to the login page, but remembers the course as
  // the page to open after the login. A scan would replace the page the student wanted to see.
  const isAskedToLogIn = document.querySelector(PASSWORD_FIELD) !== null
  if (isAskedToLogIn) return

  chrome.runtime.sendMessage({
    command: COMMANDS.CHECK_BACKGROUND_SCAN,
    isLoggedInToMoodle: page !== undefined && !isLoggedOutPage(document.body.innerHTML),
  } satisfies CheckBackgroundScanMessage)
}

initIconBeforeBackgroundScan()

async function updateVueState() {
  const localStorage = (await chrome.storage.local.get()) as ExtensionStorage
  const {
    options,
    nUpdates,
    backgroundScanNeedsLogin,
    userHasRated,
    totalDownloadedFiles,
    rateHintLevel,
  } = localStorage
  logger.debug({ localStorage })
  chrome.runtime.sendMessage({
    command: COMMANDS.STATE,
    state: {
      page,
      options,
      nUpdates,
      backgroundScanNeedsLogin,
      userHasRated,
      totalDownloadedFiles,
      rateHintLevel,
    },
  } satisfies StateMessage)
}

chrome.runtime.onMessage.addListener(async (message: Message) => {
  const { command } = message
  logger.debug({ contentCommand: command })

  if (command === COMMANDS.GET_STATE) {
    updateVueState()
  }

  if (command === COMMANDS.TRACK_PAGE_VIEW) {
    if (page === undefined) return

    sendEvent(`view-${page}-page`, true)
    sendPageSample(page)
  }

  if (command === COMMANDS.RATE_CLICK) {
    await chrome.storage.local.set({
      userHasRated: true,
    } satisfies Partial<ExtensionStorage>)
    updateVueState()
  }

  if (command === COMMANDS.AVOID_RATE_CLICK) {
    const { rateHintLevel } = (await chrome.storage.local.get()) as ExtensionStorage
    await chrome.storage.local.set({
      rateHintLevel: rateHintLevel + 1,
    } satisfies Partial<ExtensionStorage>)
    updateVueState()
  }
})

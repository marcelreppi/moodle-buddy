import {
  CourseData,
  ExtensionOptions,
  ExtensionStorage,
  StoredCourseData,
  EventMessage,
  ExecuteScriptMessage,
  FeedbackMessage,
  LogMessage,
  Message,
  PageDataMessage,
  SetBadgeMessage,
} from "types"
import { removeLoginWarning, stopBackgroundScanning } from "./backgroundScanner"
import { clearCourseContexts } from "../tracking/pageStorage"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { hasFirefoxDataPermissions, isFirefoxExtension } from "@shared/firefoxDataConsent"
import { isDev } from "@shared/helpers"
import { isVersionLowerThan } from "@shared/versions"
import {
  SECTION_NUMBERING,
  getInitialSectionNumbering,
  getSectionNumberingAfterOptionsChange,
} from "@shared/sectionNumbering"
import { uuidv4, setIcon, setBadgeText } from "./helpers"
import { sendEvent, sendPageData, sendFeedback, sendLog } from "./tracker"
import { addDevLogEntry } from "@shared/devLog"
import logger from "@shared/logger"
import { COMMANDS } from "@shared/constants"

const defaultOptions = defaultExtensionOptions
const WEBSITE_INSTALL_REF = "moodle-buddy-extension"
const WEBSITE_INSTALL_PAGE_URL = "https://moodlebuddy.com/install"
const LOCAL_INSTALL_PAGE_URL = "/pages/install/install.html"
const UPDATE_PAGE_URL = "/pages/update/update.html"
const CONSENT_PAGE_URL = "/pages/consent/consent.html"
const FIRST_VERSION_WITH_FIREFOX_CONSENT = "1.60.0"
const WEBSITE_UNINSTALL_PAGE_URL = "https://moodlebuddy.com/uninstall"

const initialStorage: ExtensionStorage = {
  options: defaultOptions,
  browserId: uuidv4(),
  overviewCourseLinks: [], // Used for background scanning
  nUpdates: 0, // Used for storing updates from background scan
  nUpdatesByCourseLink: {},
  userHasRated: false,
  totalDownloadedFiles: 0,
  rateHintLevel: 1,
  courseData: {},
  sectionNumbering: SECTION_NUMBERING.MOODLE,
  lastBackgroundScanMillis: Date.now(),
  backgroundScanNeedsLogin: false,
}

function getWebsiteInstallUrl(): string {
  const queryParams = new URLSearchParams({
    ref: WEBSITE_INSTALL_REF,
    utm_source: WEBSITE_INSTALL_REF,
    utm_medium: "extension",
    utm_campaign: "install",
    browserId: initialStorage.browserId,
    version: chrome.runtime.getManifest().version,
    informationUrl: chrome.runtime.getURL("pages/information/information.html"),
  })

  return `${WEBSITE_INSTALL_PAGE_URL}?${queryParams.toString()}`
}

function getWebsiteUninstallUrl(browserId: string): string {
  const queryParams = new URLSearchParams({
    browserId,
    version: chrome.runtime.getManifest().version,
  })

  return `${WEBSITE_UNINSTALL_PAGE_URL}?${queryParams.toString()}`
}

// Newer versions of Firefox ask in their installation dialog
async function needsFirefoxConsentAfterInstallation(): Promise<boolean> {
  return isFirefoxExtension() && !(await hasFirefoxDataPermissions())
}

async function onInstall() {
  await chrome.storage.local.set({
    ...initialStorage,
  } satisfies ExtensionStorage)

  const url = isDev ? LOCAL_INSTALL_PAGE_URL : getWebsiteInstallUrl()
  await chrome.tabs.create({ url })
  if (await needsFirefoxConsentAfterInstallation()) {
    await chrome.tabs.create({ url: CONSENT_PAGE_URL, active: true })
  }

  sendEvent("install", false)
}

function needsFirefoxConsentAfterUpdate(previousVersion: string): boolean {
  return (
    isFirefoxExtension() && isVersionLowerThan(previousVersion, FIRST_VERSION_WITH_FIREFOX_CONSENT)
  )
}

async function openUpdatePages(previousVersion: string) {
  await chrome.tabs.create({ url: UPDATE_PAGE_URL })
  if (needsFirefoxConsentAfterUpdate(previousVersion)) {
    await chrome.tabs.create({ url: CONSENT_PAGE_URL, active: true })
  }
}

async function onUpdate(previousVersion: string) {
  const localStorage = (await chrome.storage.local.get()) as ExtensionStorage
  const localOptions = localStorage.options

  // Merge existing options
  let updatedOptions = { ...defaultOptions }
  if (localOptions) {
    updatedOptions = { ...updatedOptions, ...localOptions }
  }

  // Transfer course data from localStorage to courseData object
  let updatedCourseData: StoredCourseData = {}
  // Add current state
  if (localStorage.courseData) {
    updatedCourseData = { ...localStorage.courseData }
  }
  // Transfer the data
  for (const key in localStorage) {
    if (key.startsWith("http")) {
      updatedCourseData[key] = localStorage[key] as CourseData
      delete localStorage[key]
    }
  }
  // Remove from localStorage
  await chrome.storage.local.remove(Object.keys(updatedCourseData))

  // Merge existing storage data
  await chrome.storage.local.set({
    ...initialStorage,
    ...localStorage,
    courseData: updatedCourseData,
    options: updatedOptions,
    sectionNumbering: localStorage.sectionNumbering ?? getInitialSectionNumbering(localOptions),
  } satisfies ExtensionStorage)

  if (isDev) {
    await chrome.storage.local.set({
      ...initialStorage,
      options: defaultOptions,
      browserId: localStorage.browserId,
    } satisfies ExtensionStorage)
  }

  sendEvent("update", false)

  if (!isDev) {
    await openUpdatePages(previousVersion)
  }
}

chrome.runtime.onInstalled.addListener(async (details) => {
  switch (details.reason) {
    case "install":
      await onInstall()
      break
    case "update":
      await onUpdate(details.previousVersion ?? "")
      break
    default:
      break
  }

  const { browserId } = (await chrome.storage.local.get("browserId")) as Pick<
    ExtensionStorage,
    "browserId"
  >
  chrome.runtime.setUninstallURL(getWebsiteUninstallUrl(browserId))
})

const LOCAL_STORAGE_AREA = "local"

async function updateSectionNumbering(changedOptions: ExtensionOptions) {
  const { sectionNumbering } = (await chrome.storage.local.get(
    "sectionNumbering"
  )) as Partial<ExtensionStorage>
  const updatedNumbering = getSectionNumberingAfterOptionsChange(sectionNumbering, changedOptions)
  if (updatedNumbering !== sectionNumbering) {
    await chrome.storage.local.set({
      sectionNumbering: updatedNumbering,
    } satisfies Partial<ExtensionStorage>)
  }
}

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  const haveOptionsChanged = areaName === LOCAL_STORAGE_AREA && changes.options !== undefined
  if (!haveOptionsChanged) return

  const options = changes.options.newValue as ExtensionOptions | undefined
  if (!options) return
  if (!options.enableBackgroundScanning) {
    stopBackgroundScanning()
  }
  if (!options.enableBackgroundScanning || !options.warnAboutMissingLogin) {
    await removeLoginWarning()
  }
  await updateSectionNumbering(options)
})

chrome.runtime.onMessage.addListener(
  async (message: Message, sender: chrome.runtime.MessageSender) => {
    const { command } = message
    logger.debug({ backgroundCommand: command })

    switch (command) {
      case COMMANDS.EVENT:
        const { event, saveURL, eventData } = message as EventMessage
        sendEvent(event, saveURL, eventData)
        break
      case COMMANDS.PAGE_DATA:
        const { pageData, structureKey } = message as PageDataMessage
        sendPageData(pageData, structureKey)
        break
      case COMMANDS.FEEDBACK:
        const { feedbackData } = message as FeedbackMessage
        sendFeedback(feedbackData)
        break
      case COMMANDS.SET_ICON:
        setIcon(sender.tab?.id)
        break
      case COMMANDS.SET_BADGE:
        const { text, global } = message as SetBadgeMessage
        const tabId = global ? undefined : sender.tab?.id
        setBadgeText(text, tabId)
        break
      case COMMANDS.LOG:
        const { logData } = message as LogMessage
        sendLog(logData)
        break
      case COMMANDS.CLEAR_COURSE_DATA:
        await clearCourseContexts()
        await chrome.storage.local.set({
          courseData: {},
        } satisfies Partial<ExtensionStorage>)
        void addDevLogEntry("Cleared the stored data of all courses")
        break
      case COMMANDS.RESET_STORAGE:
        await clearCourseContexts()
        await chrome.storage.local.set({
          ...initialStorage,
        } satisfies Partial<ExtensionStorage>)
        await setBadgeText("")
        void addDevLogEntry("Reset the storage. Open your Moodle dashboard to find courses again")
        break
      case COMMANDS.DEV_CLEAR_SEEN_RESOURCES:
        const { courseData } = (await chrome.storage.local.get("courseData")) as ExtensionStorage
        Object.keys(courseData).forEach((courseLink) => {
          const data = courseData[courseLink]
          data.seenResources = []
          delete data.seenFileKeys
          delete data.reuploadedResources
          delete data.missingResources
          delete data.reappearedResources
          delete data.missingActivities
          delete data.reappearedActivities
          data.seenActivities = []
        })
        await chrome.storage.local.set({
          courseData,
        } satisfies Partial<ExtensionStorage>)
        void addDevLogEntry(
          `Forgot the seen resources of all known courses (${Object.keys(courseData).length}). Reload the page or scan to see them as new`
        )
        break
      case COMMANDS.EXECUTE_SCRIPT:
        if (!sender.tab?.id) {
          throw new Error("Error on event execute-script: Sender tab id was empty")
        }
        const { scriptName } = message as ExecuteScriptMessage
        chrome.scripting.executeScript({
          target: {
            tabId: sender.tab?.id,
          },
          files: [`content-scripts/${scriptName}.js`],
        })
        break
      default:
        break
    }
  }
)

chrome.tabs.onHighlighted.addListener(async (tab) => {
  chrome.tabs.sendMessage(tab.tabIds[0], {
    command: COMMANDS.ENSURE_CORRECT_BADGE,
  })
})

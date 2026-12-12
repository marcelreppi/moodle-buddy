import {
  ExecuteScriptMessage,
  ExtensionStorage,
  Message,
  ScriptName,
  SetBadgeMessage,
  SupportedPage,
} from "types"
import { isDev } from "@shared/helpers"
import { checkForMoodle } from "@shared/parser"
import { getMoodleBaseURL, getURLRegex } from "@shared/regexHelpers"
import logger from "@shared/logger"
import { COMMANDS } from "@shared/constants"
import { loadOptions } from "@shared/options"

const pageToScriptMapping: Record<NonNullable<SupportedPage>, ScriptName> = {
  course: "coursePage",
  activity: "activityPage",
  dashboard: "dashboardPage",
  videoservice: "videoservicePage",
}

async function setDefaultMoodleURL() {
  const options = await loadOptions()

  if (!options.autoSetMoodleURL) return

  const baseURL = getMoodleBaseURL(location.href)
  // Keep the stored URL when the site address cannot be derived from this page
  if (baseURL === "") return

  await chrome.storage.local.set({
    options: {
      ...options,
      defaultMoodleURL: `${baseURL}/my`,
    },
  } satisfies Partial<ExtensionStorage>)
}

// The addresses under which Moodle itself serves the dashboard
const dashboardPathRegex = /\/my(\/|\/index\.php|\/courses\.php)?$/i

export function getSupportedPage(href = location.href): SupportedPage | undefined {
  // The dashboard pattern matches "/my" anywhere in the address
  const matchesDashboardPattern = Boolean(href.match(getURLRegex("dashboard")))

  // An address of the dashboard itself is the dashboard, whatever else it contains
  const addressWithoutQuery = href.split(/[?#]/)[0]
  if (matchesDashboardPattern && dashboardPathRegex.test(addressWithoutQuery)) return "dashboard"

  const coursePageRegex = getURLRegex("course")
  const courseResourcesPageRegex = getURLRegex("courseResources")
  const isCoursePage = Boolean(href.match(coursePageRegex) || href.match(courseResourcesPageRegex))
  if (isCoursePage) return "course"

  const activityPageRegex = getURLRegex("activity")
  const isActivityPage = Boolean(href.match(activityPageRegex))
  if (isActivityPage) return "activity"

  const videoServicePageRegex = getURLRegex("videoservice")
  const isVideoServicePage = Boolean(href.match(videoServicePageRegex))
  if (isVideoServicePage) return "videoservice"

  // Any other address that contains "/my", such as "/local/mycourses", is the dashboard only when
  // it is none of the pages above. A course of a Moodle installed in "/mymoodle" is a course.
  if (matchesDashboardPattern) return "dashboard"

  if (isDev) {
    // Match the file name only, ignoring the query string
    const filename = new URL(href).pathname.split("/").pop()?.toLowerCase()
    if (filename?.includes("course")) return "course"
    if (filename?.includes("dashboard")) return "dashboard"
    if (filename?.includes("activity")) return "activity"
    if (filename?.includes("videoservice")) return "videoservice"
  }

  return undefined
}

async function initIconAndBadge(page: SupportedPage | undefined) {
  if (page === undefined) {
    const { nUpdates } = (await chrome.storage.local.get("nUpdates")) as ExtensionStorage
    const text = nUpdates === 0 ? "" : nUpdates.toString()
    chrome.runtime.sendMessage({
      command: COMMANDS.SET_BADGE,
      text,
      global: true,
    } satisfies SetBadgeMessage)
  } else {
    chrome.runtime.sendMessage({
      command: COMMANDS.SET_ICON,
    } satisfies Message)

    chrome.runtime.sendMessage({
      command: COMMANDS.SET_BADGE,
      text: "",
      global: true,
    } satisfies SetBadgeMessage)
  }
}

export function detectPage(): SupportedPage | undefined {
  let page: SupportedPage | undefined

  const isMoodlePage = checkForMoodle()

  if (isMoodlePage) {
    setDefaultMoodleURL()
    page = getSupportedPage()
    logger.debug({ supportedPage: page })
  }

  initIconAndBadge(page)

  if (page !== undefined) {
    chrome.runtime.sendMessage({
      command: COMMANDS.EXECUTE_SCRIPT,
      scriptName: pageToScriptMapping[page],
    } satisfies ExecuteScriptMessage)
  }

  return page
}

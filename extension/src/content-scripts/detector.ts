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
import { getGlobalBadgeText } from "@shared/badge"
import { loadOptions } from "@shared/options"

const FOLDER_PAGE_TYPE = "mod-folder-view"
const FOLDER_PAGE_PATH = /\/mod\/folder\/view\.php$/i

const pageToScriptMapping: Record<NonNullable<SupportedPage>, ScriptName> = {
  course: "coursePage",
  activity: "activityPage",
  folder: "folderPage",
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

/**
 * Reads the kind of page from what Moodle says about the page itself.
 *
 * Moodle writes the type of every page into the id of the body element: "page-" followed by
 * the path of the script inside the Moodle folder with "-" for "/", for example
 * "page-mod-quiz-view" for /mod/quiz/view.php (lib/pagelib.php: initialise_default_pagetype
 * and magic_get_bodyid). Unlike the address, it does not contain the folder Moodle is
 * installed in or anything from the query.
 *
 * These scripts set a type of their own. Read from the Moodle source of 3.9 to 5.3 and of the
 * development branch:
 *   my/index.php, my/courses.php (since 4.0)   "my-index"
 *   course/view.php                             "course-view-<format>"
 *   course/section.php (since 4.4)              "course-view-section-<format>"
 *
 * Returns undefined for every other page and for themes that do not write the id.
 */
export function getPageFromBodyId(bodyId: string): SupportedPage | undefined {
  const pageType = bodyId.match(/^page-(.+)$/)?.[1]
  if (pageType === undefined) return undefined

  if (pageType === "my-index") return "dashboard"

  if (/^course-(view(-.+)?|resources)$/.test(pageType)) return "course"

  // The video service is an activity module with a page script of its own
  if (pageType === "mod-videoservice-view") return "videoservice"

  if (pageType === FOLDER_PAGE_TYPE) return "folder"

  if (/^mod-(?!resource|folder)[a-z][a-z0-9_]*-/.test(pageType)) return "activity"

  return undefined
}

// Moodle also gives the type of a course to its list of participants, the profile of a participant
// and the report, backup, import and export menus (user/index.php, user/view.php, report/view.php,
// ...), and the type of an activity to the form that edits it (course/modedit.php).
const SCRIPT_PATH_REGEX = /\.php$/i
const COURSE_SCRIPT_PATH_REGEX = /\/course\/(view|section|resources)\.php$/i
const ACTIVITY_SCRIPT_PATH_REGEX = /\/mod\/.+\.php$/i

function isScriptOfOtherPage(declaredPage: SupportedPage, addressWithoutQuery: string): boolean {
  if (!SCRIPT_PATH_REGEX.test(addressWithoutQuery)) return false

  if (declaredPage === "course") return !COURSE_SCRIPT_PATH_REGEX.test(addressWithoutQuery)
  if (declaredPage === "activity") return !ACTIVITY_SCRIPT_PATH_REGEX.test(addressWithoutQuery)
  return false
}

// The addresses under which Moodle serves the dashboard: /my/ runs my/index.php in every
// version, my/courses.php exists since Moodle 4.0
const dashboardPathRegex = /\/my(\/|\/index\.php|\/courses\.php)?$/i

/**
 * Tells which kind of supported page this is. The id of the body element decides if it names
 * one. The address is only used for pages without such an id and for pages that are not part
 * of Moodle itself, such as the course overview of a plugin under /local/mycourses.
 */
export function getSupportedPage(href = location.href, bodyId = ""): SupportedPage | undefined {
  const addressWithoutQuery = href.split(/[?#]/)[0]
  const declaredPage = getPageFromBodyId(bodyId)
  if (declaredPage !== undefined) {
    return isScriptOfOtherPage(declaredPage, addressWithoutQuery) ? undefined : declaredPage
  }

  // The dashboard pattern matches "/my" anywhere in the address
  const matchesDashboardPattern = Boolean(href.match(getURLRegex("dashboard")))

  // An address of the dashboard itself is the dashboard, whatever else it contains
  if (matchesDashboardPattern && dashboardPathRegex.test(addressWithoutQuery)) return "dashboard"

  if (FOLDER_PAGE_PATH.test(addressWithoutQuery)) {
    return "folder"
  }

  const coursePageRegex = getURLRegex("course")
  const courseResourcesPageRegex = getURLRegex("courseResources")
  const isCoursePage = Boolean(href.match(coursePageRegex) || href.match(courseResourcesPageRegex))
  if (isCoursePage) return "course"

  // Before the activity check, which matches the address of every activity module
  const videoServicePageRegex = getURLRegex("videoservice")
  const isVideoServicePage = Boolean(href.match(videoServicePageRegex))
  if (isVideoServicePage) return "videoservice"

  const activityPageRegex = getURLRegex("activity")
  const isActivityPage = Boolean(href.match(activityPageRegex))
  if (isActivityPage) return "activity"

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

export async function initIconAndBadge(page: SupportedPage | undefined): Promise<void> {
  if (page === undefined) {
    const storage = (await chrome.storage.local.get([
      "nUpdates",
      "backgroundScanNeedsLogin",
    ])) as ExtensionStorage
    chrome.runtime.sendMessage({
      command: COMMANDS.SET_BADGE,
      text: getGlobalBadgeText(storage),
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
    page = getSupportedPage(location.href, document.body?.id ?? "")
    logger.debug({ supportedPage: page })
  }

  if (page !== undefined) {
    chrome.runtime.sendMessage({
      command: COMMANDS.EXECUTE_SCRIPT,
      scriptName: pageToScriptMapping[page],
    } satisfies ExecuteScriptMessage)
  }

  return page
}

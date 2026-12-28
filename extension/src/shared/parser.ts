import { ExtensionOptions } from "types"
import { UNKNOWN_FILENAME } from "./constants"
import { getURLRegex } from "./regexHelpers"
import { parseURL } from "./url"
import logger from "./logger"

export function checkForMoodle(): boolean {
  // Check for unique moodle DOM element
  const isMoodle = Boolean(document.querySelector("#region-main"))
  logger.debug({ isMoodle })
  return isMoodle
}

export function isCourseTilesFormat(document: Document): boolean {
  return Boolean(document.querySelector("#format-tiles-multi-section-page"))
}

/**
 * Custom selectors are typed in by the user. An invalid selector is treated like one that
 * matches nothing so that it cannot break the scan.
 */
export const UNKNOWN_COURSE_NAME = "Unknown Course"
export const UNKNOWN_COURSE_SHORTCUT = "Unknown Shortcut"
const NAVBAR_SELECTOR = "#page-navbar"
const BREADCRUMB_LINK_SELECTOR = "li a"

function queryCustomSelector(root: ParentNode, selector: string): Element | null {
  try {
    return root.querySelector(selector)
  } catch {
    return null
  }
}

export function parseCourseShortcut(document: Document, options: ExtensionOptions): string {
  if (options.customSelectorCourseShortcut) {
    const customSelectorResult = queryCustomSelector(document, options.customSelectorCourseShortcut)
    if (customSelectorResult) {
      const textContent = customSelectorResult?.textContent?.trim()
      if (textContent) {
        return textContent
      }
    }
  }

  const shortcutNode = document.querySelector("a[aria-current='page']")
  if (shortcutNode) {
    const textContent = shortcutNode?.textContent?.trim()
    if (textContent) {
      return textContent
    }
  }

  const navbar = document.querySelector(NAVBAR_SELECTOR)
  const courseBreadcrumb = navbar && findCourseBreadcrumb(navbar)
  return courseBreadcrumb?.textContent?.trim() || UNKNOWN_COURSE_SHORTCUT
}

export function parseCourseNameFromCoursePage(
  document: Document,
  options: ExtensionOptions
): string {
  if (options.customSelectorCourseName) {
    const customSelectorResult = queryCustomSelector(document, options.customSelectorCourseName)
    if (customSelectorResult) {
      const textContent = customSelectorResult?.textContent?.trim()
      if (textContent) {
        return textContent
      }
    }
  }

  const header = document.querySelector(".page-header-headings")
  if (header && header.children.length > 0) {
    const textContent = header.children[0]?.textContent?.trim()
    if (textContent) {
      return textContent
    }
  }

  const shortcutNode = document.querySelector<HTMLAnchorElement>("a[aria-current='page']")
  if (shortcutNode) {
    const title = shortcutNode?.title?.trim()
    if (title) {
      return title
    }

    const textContent = shortcutNode?.textContent?.trim()
    if (textContent) {
      return textContent
    }
  }

  const mainHTML = document.querySelector("#region-main")
  if (mainHTML) {
    const firstHeader = mainHTML.querySelector("h1")
    if (firstHeader) {
      const textContent = firstHeader?.textContent?.trim()
      if (textContent) {
        return textContent
      }
    }
  }

  const possibleTitleContainers = document.querySelectorAll("#page, #page-header, #page-navbar")
  if (possibleTitleContainers) {
    for (const container of Array.from(possibleTitleContainers)) {
      const titleElement = container.querySelector("h1")
      if (titleElement) {
        const textContent = titleElement?.textContent?.trim()
        if (textContent) {
          return textContent
        }
      }
    }
  }

  const shortcut = parseCourseShortcut(document, options)
  if (shortcut !== "" && shortcut !== UNKNOWN_COURSE_SHORTCUT) {
    return shortcut
  }

  return UNKNOWN_COURSE_NAME
}

/**
 * The breadcrumb link of the course: its title is the course name, its text the short name.
 *
 * The course is not always the first item. The Classic theme, and Boost before Moodle 4.0,
 * print the whole trail: "Dashboard / My courses / <course> / <section> / <activity>".
 */
function findCourseBreadcrumb(navbar: Element): Element | null {
  return findBreadcrumbLinks(navbar).find(isLinkToCourse) ?? null
}

// A section is linked as course/view.php?id=1&section=2 too, with the section title as its text.
// Formats with one section per page link the course like that as well, to its first section:
// only this link has the course name as its title.
function isLinkToCourse(link: Element): boolean {
  if (!isLinkToCoursePage(link)) {
    return false
  }
  return !isLinkToSection(link) || hasTitle(link)
}

function findBreadcrumbWithCourseId(navbar: Element): Element | null {
  return findBreadcrumbLinks(navbar).find(isLinkToCoursePage) ?? null
}

function findBreadcrumbLinks(navbar: Element): Element[] {
  return Array.from(navbar.querySelectorAll(BREADCRUMB_LINK_SELECTOR))
}

const COURSE_PAGE_LINK_REGEX = /\/course\/view\.php\?id=\d/
const SECTION_PARAMETER_REGEX = /[?&]section=/

function isLinkToCoursePage(link: Element): boolean {
  return COURSE_PAGE_LINK_REGEX.test(link.getAttribute("href") ?? "")
}

function isLinkToSection(link: Element): boolean {
  return SECTION_PARAMETER_REGEX.test(link.getAttribute("href") ?? "")
}

// Without a link to the course, the first breadcrumb is only the course when it has the course
// name as its title. Otherwise it is a category, the dashboard or the section.
function findFirstBreadcrumbWithTitle(navbar: Element): Element | null {
  const firstBreadcrumb = navbar.querySelector(BREADCRUMB_LINK_SELECTOR)
  return firstBreadcrumb && hasTitle(firstBreadcrumb) ? firstBreadcrumb : null
}

function hasTitle(link: Element): boolean {
  return Boolean(link.getAttribute("title")?.trim())
}

/**
 * The heading of an activity page, if it is the name of the course. That is the case before
 * Moodle 4.0 and in the Classic theme, where the activity has a heading of its own. Boost shows
 * the name of the activity there since Moodle 4.0.
 */
export function parseCourseHeadingOfActivityPage(document: Document): string | undefined {
  const heading = document.querySelector(".page-header-headings h1")?.textContent?.trim()
  const isHeadingOfActivity =
    document.querySelector(".page-context-header .activityicon") !== null ||
    heading === parseActivityNameFromPage(document)
  return isHeadingOfActivity ? undefined : heading || undefined
}

export function parseCourseNameFromNavBar(document: Document, options: ExtensionOptions): string {
  if (options.customSelectorCourseName) {
    const customSelectorResult = queryCustomSelector(document, options.customSelectorCourseName)
    if (customSelectorResult) {
      const textContent = customSelectorResult?.textContent?.trim()
      if (textContent) {
        return textContent
      }
    }
  }

  const navbar = document.querySelector("#page-navbar")
  const breadcrumbs = navbar?.querySelectorAll("li a")
  if (navbar && breadcrumbs && breadcrumbs.length > 0) {
    const courseBreadcrumb = findCourseBreadcrumb(navbar) ?? breadcrumbs[0]
    const title = courseBreadcrumb?.getAttribute("title")?.trim()
    if (title) {
      return title
    }
  }

  return UNKNOWN_COURSE_NAME
}

export function parseCourseShortcutFromNavBar(
  document: Document,
  options: ExtensionOptions
): string {
  if (options.customSelectorCourseShortcut) {
    const customSelectorResult = queryCustomSelector(document, options.customSelectorCourseShortcut)
    if (customSelectorResult) {
      const textContent = customSelectorResult?.textContent?.trim()
      if (textContent) {
        return textContent
      }
    }
  }

  const navbar = document.querySelector(NAVBAR_SELECTOR)
  if (!navbar) {
    return UNKNOWN_COURSE_SHORTCUT
  }

  const courseBreadcrumb = findCourseBreadcrumb(navbar) ?? findFirstBreadcrumbWithTitle(navbar)
  return courseBreadcrumb?.textContent?.trim() || UNKNOWN_COURSE_SHORTCUT
}

export function parsePageTitle(document: Document, options: ExtensionOptions): string {
  return parseCourseNameFromCoursePage(document, options)
}

const ACTIVITY_NAME_ATTRIBUTE = "data-activityname"
const ACTIVITY_NAME_SELECTORS = ["#region-main h2", ".page-header-headings h1"]
const ACTIVITY_DESCRIPTION_SELECTOR = "#intro"

/**
 * The name of the activity an activity page belongs to. Moodle 4.3 and later write it into
 * the activity header. Before that it is the heading of the main region and, in the Boost
 * theme of Moodle 4.0 to 4.2, the heading of the page. Headings that a teacher wrote into the
 * description are not the name.
 */
export function parseActivityNameFromPage(document: Document): string {
  const declaredName = document
    .querySelector(`[${ACTIVITY_NAME_ATTRIBUTE}]`)
    ?.getAttribute(ACTIVITY_NAME_ATTRIBUTE)
    ?.trim()
  if (declaredName) {
    return declaredName
  }

  for (const selector of ACTIVITY_NAME_SELECTORS) {
    const headings = Array.from(document.querySelectorAll(selector))
    const heading = headings.find((element) => !element.closest(ACTIVITY_DESCRIPTION_SELECTOR))
    const name = heading?.textContent?.trim()
    if (name) {
      return name
    }
  }

  return ""
}

const pageLinkParams = ["id", "section", "sectionid", "chapterid", "pageid", "rid"]

/**
 * Storage key for section and activity pages: the URL reduced to the parameters that identify
 * the page, so that anchors and incidental parameters do not create separate entries.
 *
 * Without an id the page is identified by a parameter of its own, for example the discussion
 * in /mod/forum/discuss.php?d=5 or the attempt in /mod/quiz/review.php?attempt=9&cmid=7, so all
 * parameters are kept.
 */
export function parsePageLink(href: string): string {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return href
  }

  if (!url.searchParams.has("id")) {
    return `${url.origin}${url.pathname}${url.search}`
  }

  const params = new URLSearchParams()
  for (const param of pageLinkParams) {
    const value = url.searchParams.get(param)
    if (value !== null) params.set(param, value)
  }

  const query = params.toString()
  return `${url.origin}${url.pathname}${query ? `?${query}` : ""}`
}

const SITE_COURSE_ID = 1
const COURSE_ID_IN_BODY_CLASS_REGEX = /(?:^|\s)course-(\d+)(?:\s|$)/
const COURSE_ID_IN_SCRIPT_REGEX = /"courseId":(\d+)/

function isIdOfCourse(id: string | undefined): id is string {
  return id !== undefined && Number(id) > SITE_COURSE_ID
}

export function parseCourseId(document: Document): string | undefined {
  const idInBodyClass = document.body?.className?.match(COURSE_ID_IN_BODY_CLASS_REGEX)?.[1]
  if (isIdOfCourse(idInBodyClass)) {
    return idInBodyClass
  }

  for (const script of Array.from(document.querySelectorAll("script"))) {
    const idInScript = script.textContent?.match(COURSE_ID_IN_SCRIPT_REGEX)?.[1]
    if (isIdOfCourse(idInScript)) {
      return idInScript
    }
  }

  return undefined
}

const COURSE_PAGE_PATH = "/course/view.php"
const ID_PARAMETER = "id"
const MOODLE_BASE_PATH_REGEX = /^(.*?)\/(?:course|mod)\//

function getCourseLink(origin: string, coursePagePath: string, courseId: string): string {
  return `${origin}${coursePagePath}?${ID_PARAMETER}=${courseId}`
}

// On course/view.php the id parameter is the course id. On course/section.php and on activity
// pages it is not.
function getCourseLinkOfCoursePage(pageURL: URL): string | undefined {
  const pageId = pageURL.searchParams.get(ID_PARAMETER)
  const isCoursePage = pageURL.pathname.endsWith(COURSE_PAGE_PATH)
  if (!isCoursePage || !pageId) {
    return undefined
  }
  return getCourseLink(pageURL.origin, pageURL.pathname, pageId)
}

function getCourseLinkOfCourseId(pageURL: URL, document: Document): string | undefined {
  const moodleBasePath = pageURL.pathname.match(MOODLE_BASE_PATH_REGEX)?.[1]
  const courseId = parseCourseId(document)
  if (moodleBasePath === undefined || !courseId) {
    return undefined
  }
  return getCourseLink(pageURL.origin, `${moodleBasePath}${COURSE_PAGE_PATH}`, courseId)
}

function getCourseLinkOfBreadcrumb(pageURL: URL, document: Document): string | undefined {
  const navbar = document.querySelector(NAVBAR_SELECTOR)
  const breadcrumbURL = parseURL(navbar && findBreadcrumbWithCourseId(navbar)?.getAttribute("href"))
  const breadcrumbId = breadcrumbURL?.searchParams.get(ID_PARAMETER)
  const isSameSite = breadcrumbURL?.origin === pageURL.origin
  if (!breadcrumbURL || !breadcrumbId || !isSameSite) {
    return undefined
  }
  return getCourseLink(breadcrumbURL.origin, breadcrumbURL.pathname, breadcrumbId)
}

export function parseCourseLinkFromPage(document: Document, pageLink: string): string | undefined {
  const pageURL = parseURL(pageLink)
  if (!pageURL) {
    return undefined
  }

  return (
    getCourseLinkOfCoursePage(pageURL) ??
    getCourseLinkOfCourseId(pageURL, document) ??
    getCourseLinkOfBreadcrumb(pageURL, document)
  )
}

const MODULE_TYPE_REGEX = /\/mod\/([^/]+)\//

// "assign:7" for /mod/assign/view.php?id=7
export function getModuleKey(href: string): string | undefined {
  const url = parseURL(href)
  const moduleType = url?.pathname.match(MODULE_TYPE_REGEX)?.[1]
  const moduleId = url?.searchParams.get(ID_PARAMETER)
  if (!moduleType || !moduleId) {
    return undefined
  }
  return `${moduleType}:${moduleId}`
}

export function parseCourseLink(htmlString: string): string {
  const courseURLRegex = getURLRegex("course")
  const match = htmlString.match(courseURLRegex)
  return match ? match[0] : htmlString
}

type QuerySelectorTypes =
  | "file"
  | "folder"
  | "pluginfile"
  | "url"
  | "activity"
  | "video"
  | "audio"
  | "image"
  | "media"
  | "videoservice"
export function getQuerySelector(type: QuerySelectorTypes, options: ExtensionOptions): string {
  const baseURL = ""
  const fileSelector = `[href*="${baseURL}/mod/resource"]`
  const folderSelector = `[href*="${baseURL}/mod/folder"]`
  const pluginFileSelector = `[href*="${baseURL}/pluginfile"]:not(.mediafallbacklink)`
  const urlSelector = `[href*="${baseURL}/mod/url"]`
  const videoSelector = `video source`
  const audioSelector = `audio source`
  // Moodle shows a small preview as the icon of an image file, next to the link to the file
  const imageSelector = `img[src*="${baseURL}/pluginfile"]:not([src*="?preview=tinyicon"]):not([src*="&preview=tinyicon"])`
  const videoServiceSelector = `video[src*="${baseURL}/mod/videoservice/file.php"]`
  // Any link with /mod/xxx except /mod/resource and /mod/folder
  const activityQuerySelector = `[href*="${baseURL}/mod/"]:not(${fileSelector}):not(${folderSelector})`

  let selector = ""
  switch (type) {
    case "file":
      selector = fileSelector
      break
    case "folder":
      selector = folderSelector
      break
    case "pluginfile":
      selector = pluginFileSelector
      break
    case "url":
      selector = urlSelector
      break
    case "activity":
      selector = activityQuerySelector
      break
    case "video":
      selector = videoSelector
      break
    case "audio":
      selector = audioSelector
      break
    case "image":
      selector = imageSelector
      break
    case "media":
      const mediaSelectors: string[] = []
      if (options.includeVideo) {
        mediaSelectors.push(videoSelector)
      }
      if (options.includeAudio) {
        mediaSelectors.push(audioSelector)
      }
      if (options.includeImage) {
        mediaSelectors.push(imageSelector)
      }
      selector = mediaSelectors.join(",") || "pleasedontmatchanything"
      break
    case "videoservice":
      selector = videoServiceSelector
      break
    default:
      break
  }

  selector = `${selector}:not(.helplinkpopup)`
  return selector
}

export function parseURLFromNode(
  node: HTMLElement,
  type: QuerySelectorTypes,
  options: ExtensionOptions
): string {
  const aTag = node.querySelector<HTMLAnchorElement>(getQuerySelector(type, options))
  if (aTag) {
    return aTag.href
  }

  if (node.tagName === "A") {
    return (node as HTMLAnchorElement).href
  }

  if (type === "pluginfile") {
    // Videos are also pluginfiles but have a different selector
    const mediaTag = node.querySelector(getQuerySelector("media", options))
    const mediaTags = ["IMG", "VIDEO", "AUDIO"]
    if (mediaTags.includes(mediaTag?.tagName ?? "")) {
      return (mediaTag as HTMLSourceElement).src
    }

    if (mediaTags.includes(node?.tagName ?? "")) {
      return (node as HTMLSourceElement).src
    }
  }

  if (node.tagName === "SOURCE") {
    return (node as HTMLSourceElement).src
  }

  return ""
}

const ACTIVITY_ICON = "img.activityicon"
const FILE_ICON_PATH = /\/f\/([^/]+)$/
const FILE_ICON_PARAMETER = /(?:^|&)image=f(?:\/|%2F)([^&]+)/i

/**
 * Moodle shows a file type icon (f/pdf, f/video, ...) for a file and for a link that points to a
 * file, and the icon of the activity for everything else. The icon name is either the end of the
 * image path or, on sites without slash arguments, the image parameter.
 */
export function parseFileIconNameFromNode(node: HTMLElement): string | undefined {
  return getFileIconName(node.querySelector(ACTIVITY_ICON)?.getAttribute("src"))
}

export function getFileIconName(iconURL: string | null | undefined): string | undefined {
  if (!iconURL) return undefined

  const [path, query = ""] = iconURL.split("#")[0].split("?")
  return path.match(FILE_ICON_PATH)?.[1] ?? query.match(FILE_ICON_PARAMETER)?.[1]
}

export function parseFileNameFromNode(node: HTMLElement): string {
  // Files or Folders
  let contentNode = node.querySelector(".instancename")
  if (contentNode) {
    const { firstChild } = contentNode
    if (firstChild) {
      const textContent = firstChild?.textContent?.trim()
      if (textContent) {
        return textContent
      }
    }
  }

  // PluginFiles
  contentNode = node.querySelector(".fp-filename")
  if (contentNode) {
    const textContent = contentNode?.textContent?.trim()
    if (textContent) {
      return textContent
    }
  }

  // Folders shown inline on the course page have neither of the above since Moodle 5.2
  const activityName = node.querySelector("[data-activityname]")?.getAttribute("data-activityname")
  if (activityName?.trim()) {
    return activityName.trim()
  }

  const textContent = node?.textContent?.trim()
  if (textContent) {
    return textContent
  }

  return UNKNOWN_FILENAME
}

// A link that somebody typed or that was copied from an old site can hold a percent sign that
// does not start a UTF-8 character: "50%.pdf", "%DCbung.pdf"
function decodeFileName(encodedFileName: string): string | undefined {
  try {
    return decodeURIComponent(encodedFileName)
  } catch {
    return undefined
  }
}

export function parseFileNameFromPluginFileURL(url: string): string {
  let fileName = ""
  const urlParts = getPathOfPluginFile(url).split("/")
  const lastUrlPart = urlParts.pop()
  if (lastUrlPart) {
    // Take everything before hash or query parameters
    const [path] = lastUrlPart.split(/[#?]/)
    fileName = path
  }

  const decodedFileName = decodeFileName(fileName)
  if (decodedFileName === undefined) return fileName
  fileName = decodedFileName

  const specialCharacters: Record<string, string> = {
    "%21": "!",
    "%23": "#",
    "%24": "$",
    "%25": "%",
    "%26": "&",
    "%27": "'",
    "%28": "(",
    "%29": ")",
    "%2A": "*",
    "%2B": "+",
    "%2C": ",",
    "%2F": "/",
    "%3A": ":",
    "%3B": ";",
    "%3D": "=",
    "%3F": "?",
    "%40": "@",
    "%5B": "[",
    "%5D": "]",
  }

  for (const percentChar of Object.keys(specialCharacters)) {
    fileName = fileName.replace(percentChar, specialCharacters[percentChar])
  }

  return fileName
}

const FILE_PARAMETER_REGEX = /\/pluginfile\.php\?(?:[^#]*&)?file=([^&#]*)/i

/** Moodle can send the path as a parameter: pluginfile.php?file=%2F21%2F…%2Fnotes.pdf */
function getPathOfPluginFile(url: string): string {
  const encodedPath = url.match(FILE_PARAMETER_REGEX)?.[1]
  return encodedPath?.replace(/%2F/gi, "/") ?? url
}

// Values of Node.nodeType, see https://developer.mozilla.org/docs/Web/API/Node/nodeType
const ELEMENT_NODE = 1
const TEXT_NODE = 3

// Moodle appends the activity type to the name for screen readers, e.g. "Slides <span>File</span>"
const HIDDEN_ACTIVITY_TYPE_CLASS = "accesshide"

export function parseActivityNameFromNode(node: HTMLElement): string {
  const contentNode = node.querySelector(".instancename")
  if (contentNode) {
    const { firstChild } = contentNode
    if (firstChild) {
      const textContent = firstChild?.textContent?.trim()
      if (textContent) {
        return textContent
      }
    }

    // The name does not have to be in the first node, e.g. when it starts with a line break.
    // Everything except the hidden activity type belongs to the name.
    const name = Array.from(contentNode.childNodes)
      .filter((child) => {
        if (child.nodeType === TEXT_NODE) return true
        return (
          child.nodeType === ELEMENT_NODE &&
          !(child as Element).classList.contains(HIDDEN_ACTIVITY_TYPE_CLASS)
        )
      })
      .map((child) => child.textContent ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .trim()
    if (name) {
      return name
    }
  }

  return "Unknown Activity"
}

export function parseActivityTypeFromNode(node: HTMLElement): string {
  const modtypeClassResult = Array.from(node.classList).find((className) =>
    className.startsWith("modtype_")
  )
  if (modtypeClassResult) {
    const activityType = modtypeClassResult.split("_")[1]
    if (activityType) {
      return activityType
    }
  }

  const contentNode = node.querySelector(".accesshide")
  if (contentNode) {
    const { firstChild } = contentNode
    if (firstChild) {
      const textContent = firstChild?.textContent?.trim()
      if (textContent) {
        return textContent
      }
    }
  }

  return "Unkown Activity Type"
}

/**
 * Moodle escapes some attributes twice (aria-label="Files &amp;amp; Documents"), which leaves
 * character references in the value read from the page.
 */
function decodeCharacterReferences(text: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"' }

  return text.replace(/&(amp|lt|gt|quot|#\d+);/g, (reference: string, name: string) => {
    if (!name.startsWith("#")) return named[name]

    try {
      return String.fromCodePoint(Number(name.slice(1)))
    } catch {
      return reference
    }
  })
}

export function parseSectionName(
  node: HTMLElement,
  document: Document,
  options: ExtensionOptions
): string {
  const defaultSectionSelector = "[id^='section-']"
  let section: Element | null
  try {
    section = node.closest(options.customSelectorSectionElement || defaultSectionSelector)
  } catch {
    section = node.closest(defaultSectionSelector)
  }
  if (!section) {
    return ""
  }

  if (options.customSelectorSectionName) {
    const customSelectorResult = queryCustomSelector(section, options.customSelectorSectionName)
    if (customSelectorResult) {
      const textContent = customSelectorResult?.textContent?.trim()
      if (textContent) {
        return textContent
      }
    }
  }

  const ariaLabel = section.attributes.getNamedItem("aria-label")?.value?.trim()
  if (ariaLabel) {
    // Moodle 3 escapes the label of a collapsed section twice
    return decodeCharacterReferences(ariaLabel)
  }

  const ariaLabelledBy = section.attributes.getNamedItem("aria-labelledby")
  if (ariaLabelledBy) {
    const label = document.getElementById(ariaLabelledBy.value)
    if (label) {
      const textContent = label?.textContent?.trim()
      if (textContent) {
        return textContent
      }
    }
  }

  const sectionNameElement = section.querySelector(".sectionname")
  if (sectionNameElement) {
    const textContent = sectionNameElement?.textContent?.trim()
    if (textContent) {
      return textContent
    }
  }

  // Tiles format section title
  const tileTitle = section.querySelector("h3")
  if (tileTitle) {
    const textContent = tileTitle?.textContent?.trim()
    if (textContent) {
      return textContent
    }
  }

  if (section.id === "section-0") {
    // Make an exception for section 0
    // Often courses contain general info in there without a section title
    return ""
  }

  return "Unknown Section"
}

/**
 * The name of the section an item is in, where Moodle states it apart from a heading. A page
 * that shows a single section has no heading inside the section since Moodle 4.4:
 * - Moodle 4.5 names the section in an attribute of the section element, which it escapes twice
 * - Moodle 4.4 marks the elements that show the name of a section, e.g. in the breadcrumb
 */
export function parseDeclaredSectionName(node: HTMLElement, document: Document): string {
  const section = node.closest("li[id^='section-']")
  if (!section) return ""

  const sectionNameAttribute = section.getAttribute("data-sectionname")?.trim()
  if (sectionNameAttribute) {
    return decodeCharacterReferences(sectionNameAttribute)
  }

  const sectionId = section.getAttribute("data-id")
  if (sectionId && /^\d+$/.test(sectionId)) {
    const label = document.querySelector(`[data-section-name-for="${sectionId}"]`)
    const textContent = label?.textContent?.trim()
    if (textContent) {
      return textContent
    }
  }

  return ""
}

const DOCUMENT_TITLE_PART_SEPARATOR = " | "
const SECTION_LABEL_END_REGEX = /[:：]/
const SELECTED_SECTION_PARAMETER = "section"

function isSelectedSection(node: HTMLElement, pageLink: string): boolean {
  const selectedSectionNumber = new URL(pageLink).searchParams.get(SELECTED_SECTION_PARAMETER)
  if (selectedSectionNumber === null) return false

  return parseSectionNumber(node) === Number(selectedSectionNumber)
}

/**
 * On course/view.php?id=1&section=2 Moodle 4.4 prints the title of the section only in the
 * document title: "Section: Files & Documents | <course> | <site>". The label in front of the
 * title depends on the language and the course format, so it is not matched by its wording.
 * The document title names the selected section, so it is not used for any other section.
 */
export function parseSectionNameFromDocumentTitle(
  node: HTMLElement,
  document: Document,
  pageLink: string,
  courseName: string
): string {
  if (courseName === "" || !isSelectedSection(node, pageLink)) return ""

  const documentTitleParts = document.title.split(DOCUMENT_TITLE_PART_SEPARATOR)
  const courseNamePosition = documentTitleParts.indexOf(courseName)
  if (courseNamePosition === -1) return ""

  const labelledSectionName = documentTitleParts
    .slice(0, courseNamePosition)
    .join(DOCUMENT_TITLE_PART_SEPARATOR)
  const labelEnd = labelledSectionName.search(SECTION_LABEL_END_REGEX)
  if (labelEnd === -1) return ""

  return labelledSectionName.slice(labelEnd + 1).trim()
}

export const SECTION_SELECTOR = "li[id^='section-']"
const SECTION_NUMBER_IN_ID_REGEX = /^section-(\d+)$/

export function parseSectionNumber(node: HTMLElement): number | undefined {
  const section = node.closest(SECTION_SELECTOR)
  const sectionNumber = section?.id.match(SECTION_NUMBER_IN_ID_REGEX)?.[1]
  if (sectionNumber === undefined) {
    return undefined
  }
  return Number(sectionNumber)
}

export function getDownloadButton(node: HTMLElement): HTMLFormElement | null {
  return node.querySelector<HTMLFormElement>(`form[action$="/mod/folder/download_folder.php"]`)
}

export function getDownloadIdTag(node: HTMLElement): HTMLInputElement | null {
  return node.querySelector<HTMLInputElement>("input[name='id']")
}

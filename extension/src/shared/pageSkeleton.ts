import { getFileTypeOfFileName } from "./fileTypes"
import { getPluginName, parseMoodleConfig } from "./moodleDiagnostics"
import { parseURL } from "./url"

/**
 * A copy of a Moodle page that shows how the page is built but not what it says.
 *
 * It does not try to recognise personal data. Everything is left out or replaced with a
 * placeholder unless it is known to be structure that the parser needs. Something that Moodle
 * or a plugin adds to its pages later is therefore removed as well.
 */
export interface PageSkeleton {
  content: string
  url: string
}

const ELEMENT_NODE = 1
const TEXT_NODE = 3

const VOID_TAGS = new Set(
  "area base br col embed hr img input link meta param source track wbr".split(" ")
)
const REMOVED_ELEMENTS = [
  "script",
  "style",
  "noscript",
  "template",
  "[data-region='message-drawer']",
  ".popover-region-content-container",
].join(",")
const EMPTIED_TAGS = new Set("svg math iframe object textarea".split(" "))

const IDENTIFIER_ATTRIBUTES = new Set([
  "aria-current",
  "aria-labelledby",
  "class",
  "data-bs-toggle",
  "data-courseid",
  "data-display",
  "data-for",
  "data-id",
  "data-number",
  "data-region",
  "data-section",
  "data-section-name-for",
  "data-sectionid",
  "data-toggle",
  "data-true-sectionid",
  "hidden",
  "id",
  "name",
  "role",
  "type",
])
const TEXT_ATTRIBUTES = new Set(["aria-label", "data-activityname", "data-sectionname", "title"])
const URL_ATTRIBUTES = new Set(["action", "href", "src"])
const STYLE_ATTRIBUTE = "style"
const VALUE_ATTRIBUTE = "value"

const HIDDEN_STYLE = "display: none"
const HIDDEN_STYLE_REGEX = /display\s*:\s*none/i

const WORD_REGEX = /[\p{L}\p{M}\p{N}]+/gu
const WHITESPACE_REGEX = /\s+/
// Shorter numbers are part of the structure, such as section-3 or col-6
const LONG_NUMBER_REGEX = /\d{3,}/g
const NUMBER_REGEX = /^\d+$/
const FIRST_PLACEHOLDER_NUMBER = 100001
// Moodle, its themes and Bootstrap write identifiers in lower case
const CODE_IDENTIFIER_REGEX = /^[a-z0-9_:[\]-]+$/

const SCRIPT_PATH_REGEX = /^(.*?\.php)(\/.*)?$/
const THEME_IMAGE_SCRIPT = "/theme/image.php"
const PLUGIN_FILE_SCRIPT = "/pluginfile.php"
const PLUGIN_NAME_REGEX = /^[a-z][a-z0-9_]*$/
const KNOWN_PATH_SEGMENTS = new Set("browse course local mod my videoservice view".split(" "))
const PERSONAL_PATH_REGEX = /\/(user|message|blog|badges)\//
const PERSONAL_PARAMETER_REGEX = /user|author|student|teacher/i
const PARAMETER_NAME_REGEX = /^[a-z_]+$/i
const MOODLE_PATH_REGEX = /\/(?:course|mod)\/.*\.php|\/pluginfile\.php/
const IMAGE_PARAMETER = "image"
const FILE_PARAMETER = "file"
const SESSION_PARAMETER = "sesskey"
const IMAGE_NAME_REGEX = /^[a-z0-9_/-]+$/
const REMOVED_VALUE = "removed"
const EXTERNAL_ORIGIN = "https://external.invalid"

const FILE_EXTENSION_REGEX = /\.[a-z0-9]+$/i

function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

function escapeAttribute(value: string): string {
  return escapeText(value).replace(/"/g, "&quot;")
}

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

/** The same word or number always gets the same placeholder, so that equal names stay equal. */
class Placeholders {
  private words = new Map<string, string>()
  private numbers = new Map<string, string>()

  replaceWords(text: string): string {
    return text.replace(WORD_REGEX, (word) => {
      const placeholder = this.words.get(word) ?? `w${this.words.size + 1}`
      this.words.set(word, placeholder)
      return placeholder
    })
  }

  replaceLongNumbers(text: string): string {
    return text.replace(LONG_NUMBER_REGEX, (number) => {
      const placeholder =
        this.numbers.get(number) ?? String(FIRST_PLACEHOLDER_NUMBER + this.numbers.size)
      this.numbers.set(number, placeholder)
      return placeholder
    })
  }

  replaceIdentifiers(identifiers: string): string {
    return identifiers
      .split(WHITESPACE_REGEX)
      .map((identifier) =>
        CODE_IDENTIFIER_REGEX.test(identifier)
          ? this.replaceLongNumbers(identifier)
          : this.replaceWords(identifier)
      )
      .join(" ")
  }

  replaceFileName(fileName: string): string {
    const hasKnownExtension = getFileTypeOfFileName(fileName) !== undefined
    const extension = hasKnownExtension ? (fileName.match(FILE_EXTENSION_REGEX)?.[0] ?? "") : ""
    const nameWithoutExtension = fileName.slice(0, fileName.length - extension.length)
    return this.replaceWords(nameWithoutExtension) + extension
  }
}

class PageSkeletonBuilder {
  private readonly placeholders = new Placeholders()
  private readonly pageURL: URL

  constructor(
    private readonly page: Document,
    href: string
  ) {
    this.pageURL = new URL(href)
  }

  build(): PageSkeleton {
    return {
      url: this.replaceURL(this.pageURL.href),
      content: this.serializeElement(this.page.documentElement),
    }
  }

  private serializeElement(element: Element): string {
    if (element.matches(REMOVED_ELEMENTS)) return ""

    const tag = element.localName.toLowerCase()
    const openingTag = `<${tag}${this.serializeAttributes(element)}>`
    if (VOID_TAGS.has(tag)) return openingTag

    const content = EMPTIED_TAGS.has(tag) ? "" : this.serializeChildren(element)
    const configuration = tag === "head" ? this.serializeMoodleConfig() : ""
    return `${openingTag}${content}${configuration}</${tag}>`
  }

  private serializeChildren(element: Element): string {
    return Array.from(element.childNodes)
      .map((child) => {
        if (child.nodeType === ELEMENT_NODE) return this.serializeElement(child as Element)
        if (child.nodeType === TEXT_NODE) {
          return escapeText(this.placeholders.replaceWords(child.textContent ?? ""))
        }
        return ""
      })
      .join("")
  }

  private serializeAttributes(element: Element): string {
    return Array.from(element.attributes)
      .map(({ name, value }) => {
        const replacedValue = this.replaceAttribute(element, name.toLowerCase(), value)
        return replacedValue === undefined ? "" : ` ${name}="${escapeAttribute(replacedValue)}"`
      })
      .join("")
  }

  private replaceAttribute(element: Element, name: string, value: string): string | undefined {
    if (IDENTIFIER_ATTRIBUTES.has(name)) return this.placeholders.replaceIdentifiers(value)
    if (TEXT_ATTRIBUTES.has(name)) return this.placeholders.replaceWords(value)
    if (URL_ATTRIBUTES.has(name)) return this.replaceURL(value)
    if (name === STYLE_ATTRIBUTE && HIDDEN_STYLE_REGEX.test(value)) return HIDDEN_STYLE

    // The form to download a folder contains the ID of the folder
    const isIdField = name === VALUE_ATTRIBUTE && element.getAttribute("name") === "id"
    if (isIdField && NUMBER_REGEX.test(value)) return this.placeholders.replaceLongNumbers(value)
    return undefined
  }

  private replaceURL(address: string): string {
    if (address === "") return ""
    if (address.startsWith("#")) return this.replaceFragment(address)

    let url: URL
    try {
      url = new URL(address, this.pageURL)
    } catch {
      return ""
    }

    const isWebAddress = url.protocol === "http:" || url.protocol === "https:"
    if (!isWebAddress) return ""

    // A Moodle can link to itself under another address, e.g. its former one or that of a VPN
    const isSameSite = url.host === this.pageURL.host
    const isMoodleAddress = isSameSite || MOODLE_PATH_REGEX.test(url.pathname)
    const origin = isSameSite ? url.origin : EXTERNAL_ORIGIN
    if (!isMoodleAddress) return `${origin}${this.replacePathSegments(url.pathname)}`

    const path = this.replaceMoodlePath(url.pathname)
    return `${origin}${path}${this.replaceQuery(url)}${this.replaceFragment(url.hash)}`
  }

  private replaceFragment(fragment: string): string {
    if (fragment === "") return ""
    return `#${this.placeholders.replaceIdentifiers(fragment.slice(1))}`
  }

  private replaceMoodlePath(path: string): string {
    const [, scriptPath, pathInScript = ""] = path.match(SCRIPT_PATH_REGEX) ?? []
    if (scriptPath === undefined) return this.replacePathSegments(path, KNOWN_PATH_SEGMENTS)
    if (scriptPath.endsWith(THEME_IMAGE_SCRIPT)) return path
    if (scriptPath.endsWith(PLUGIN_FILE_SCRIPT)) {
      return scriptPath + this.replacePluginFilePath(pathInScript)
    }
    return scriptPath + this.replacePathSegments(pathInScript)
  }

  // "/<context>/<component>/<file area>/<item>/<subfolders>/<file name>"
  private replacePluginFilePath(path: string): string {
    const [start, context, component, fileArea, ...filePath] = path.split("/")
    const hasPluginNames =
      PLUGIN_NAME_REGEX.test(component ?? "") && PLUGIN_NAME_REGEX.test(fileArea ?? "")
    if (!hasPluginNames) return this.replacePathSegments(path)

    const replacedContext = this.placeholders.replaceIdentifiers(context)
    const replacedFilePath = this.replacePathSegments(filePath.join("/"))
    return [start, replacedContext, component, fileArea, replacedFilePath].join("/")
  }

  private replacePathSegments(path: string, keptSegments = new Set<string>()): string {
    return path
      .split("/")
      .map((segment) => {
        if (keptSegments.has(segment)) return segment
        if (NUMBER_REGEX.test(segment)) return this.placeholders.replaceLongNumbers(segment)
        return encodeURIComponent(this.placeholders.replaceFileName(decodePathSegment(segment)))
      })
      .join("/")
  }

  private replaceQuery(url: URL): string {
    if (PERSONAL_PATH_REGEX.test(url.pathname)) return ""

    const parameters = Array.from(url.searchParams)
      .map(([name, value]) => {
        const replacedValue = this.replaceParameter(name, value)
        return replacedValue === undefined ? undefined : `${name}=${replacedValue}`
      })
      .filter((parameter) => parameter !== undefined)
    return parameters.length > 0 ? `?${parameters.join("&")}` : ""
  }

  private replaceParameter(name: string, value: string): string | undefined {
    const isPersonal = PERSONAL_PARAMETER_REGEX.test(name)
    if (isPersonal || !PARAMETER_NAME_REGEX.test(name)) return undefined
    if (NUMBER_REGEX.test(value)) {
      return this.placeholders.replaceLongNumbers(value)
    }
    if (name === IMAGE_PARAMETER && IMAGE_NAME_REGEX.test(value)) return value
    if (name === FILE_PARAMETER) return this.replacePluginFilePath(value)
    if (name === SESSION_PARAMETER) return REMOVED_VALUE
    return undefined
  }

  /** The parser reads these values from the scripts of the page, which are removed. */
  private serializeMoodleConfig(): string {
    const config = parseMoodleConfig(this.page)
    if (!config) return ""

    const replaceNumber = (value: unknown) => {
      const isNumber = NUMBER_REGEX.test(String(value))
      return isNumber ? Number(this.placeholders.replaceLongNumbers(String(value))) : undefined
    }
    const skeletonConfig = {
      wwwroot: parseURL(String(config.wwwroot))?.origin,
      homeurl: config.homeurl ? {} : undefined,
      sesskey: config.sesskey ? REMOVED_VALUE : undefined,
      themerev: replaceNumber(config.themerev),
      theme: getPluginName(config.theme),
      siteId: replaceNumber(config.siteId),
      apibase: config.apibase ? REMOVED_VALUE : undefined,
      contextid: replaceNumber(config.contextid),
      courseId: replaceNumber(config.courseId),
    }
    return `<script>M.cfg = ${JSON.stringify(skeletonConfig)};</script>`
  }
}

export function createPageSkeleton(page: Document, href: string): PageSkeleton {
  return new PageSkeletonBuilder(page, href).build()
}

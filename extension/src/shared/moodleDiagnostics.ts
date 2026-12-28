import type { MoodleDiagnostics } from "types"

const CONFIG_ASSIGNMENT = /(?:^|;)\s*M\.cfg\s*=\s*(\{.*?\})\s*;/s
const INLINE_HEAD_SCRIPTS = "head script:not([src])"
const PLUGIN_NAME = /^[a-z][a-z0-9_]{0,63}$/
const SITE_FORMAT = "site"
const FORMAT_CLASS_PREFIX = "format-"
const BOOTSTRAP_4_USER_MENU = '.usermenu [data-toggle="dropdown"]'
const BOOTSTRAP_5_USER_MENU = '.usermenu [data-bs-toggle="dropdown"]'

type MoodleConfig = Record<string, unknown>
type MoodleGeneration = MoodleDiagnostics["moodleGeneration"]

export function parseMoodleConfig(page: Document): MoodleConfig | undefined {
  for (const script of page.querySelectorAll(INLINE_HEAD_SCRIPTS)) {
    const assignment = script.textContent?.match(CONFIG_ASSIGNMENT)
    if (!assignment) continue

    try {
      return JSON.parse(assignment[1])
    } catch {
      return undefined
    }
  }
  return undefined
}

function estimateBootstrap5Generation(config: MoodleConfig): MoodleGeneration {
  const hasModernConfig = Boolean(config.apibase) && Boolean(config.siteId)
  if (hasModernConfig) return "5.0+"
  return undefined
}

function estimateBootstrap4Generation(config: MoodleConfig): MoodleGeneration {
  if (config.siteId) return "4.4-4.5"
  if (config.apibase) return undefined

  const hasHomeUrl = Boolean(config.homeurl)
  const hasCourseId = Boolean(config.courseId)
  if (hasHomeUrl && hasCourseId) return "4.0-4.3"
  if (!hasHomeUrl && !hasCourseId) return "3.x"
  return undefined
}

function estimateGeneration(page: Document, config: MoodleConfig): MoodleGeneration {
  const isCompleteConfig =
    Boolean(config.wwwroot) && Boolean(config.themerev) && Boolean(config.contextid)
  if (!isCompleteConfig) return undefined

  const hasBootstrap4Menu = page.querySelector(BOOTSTRAP_4_USER_MENU) !== null
  const hasBootstrap5Menu = page.querySelector(BOOTSTRAP_5_USER_MENU) !== null
  if (hasBootstrap4Menu === hasBootstrap5Menu) return undefined

  if (hasBootstrap5Menu) return estimateBootstrap5Generation(config)
  return estimateBootstrap4Generation(config)
}

export function getPluginName(value: unknown): string | undefined {
  if (typeof value === "string" && PLUGIN_NAME.test(value)) return value
  return undefined
}

function getCourseFormat(page: Document): string | undefined {
  const bodyClasses = Array.from(page.body?.classList ?? [])
  const formatClass = bodyClasses.find((name) => name.startsWith(FORMAT_CLASS_PREFIX))
  const format = getPluginName(formatClass?.slice(FORMAT_CLASS_PREFIX.length))
  if (format === SITE_FORMAT) return undefined
  return format
}

/**
 * Describes the Moodle behind a page for error reports. Every value is a guess from the markup,
 * so it is left out when the evidence is weak. Only for diagnostics: page detection and parsing
 * must never depend on it.
 */
export function getMoodleDiagnostics(page: Document): MoodleDiagnostics {
  const config = parseMoodleConfig(page)
  return {
    moodleGeneration: config && estimateGeneration(page, config),
    moodleTheme: getPluginName(config?.theme),
    courseFormat: getCourseFormat(page),
  }
}

// @ts-check
const { OPEN_LABEL } = require("./commandWarnings")
const { KNOWN_LINT_WARNINGS } = require("./knownLintWarnings")

// Webpack writes the path of a module above its code, but not above modules it wraps in a function
const MODULE_PATH_PATTERN = /^;\/\/ (?:\.\/)?(\S+)/
const WRAPPED_MODULE_PATTERN = /^\/\*{3}\/ /
const PACKAGE_NAME_PATTERN = /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//

/** @typedef {import("./knownLintWarnings").KnownLintWarning} KnownLintWarning */
/** @typedef {{ code: string, message: string, file?: string, line?: number }} LintMessage */
/** @typedef {LintMessage & { modulePath?: string, known?: KnownLintWarning }} ClassifiedWarning */

/**
 * @param {string} bundle
 * @param {number} lineNumber Starts at 1
 * @returns {string | undefined} The path of the source file the line of the bundle comes from
 */
function findModulePath(bundle, lineNumber) {
  const linesUpToWarning = bundle.split("\n").slice(0, lineNumber).reverse()
  for (const line of linesUpToWarning) {
    const modulePath = line.match(MODULE_PATH_PATTERN)?.[1]
    if (modulePath) return modulePath
    if (WRAPPED_MODULE_PATTERN.test(line)) return undefined
  }
  return undefined
}

/**
 * @param {LintMessage} warning
 * @param {(file: string) => string} readBuildFile
 * @returns {ClassifiedWarning}
 */
function classifyWarning(warning, readBuildFile) {
  if (!warning.file || !warning.line) return warning

  const modulePath = findModulePath(readBuildFile(warning.file), warning.line)
  const packageName = modulePath?.match(PACKAGE_NAME_PATTERN)?.[1]
  const known = KNOWN_LINT_WARNINGS.find(
    (candidate) => candidate.code === warning.code && candidate.packageName === packageName
  )
  return { ...warning, modulePath, known }
}

/** @param {ClassifiedWarning} warning */
function formatWarning({ code, message, file, line, modulePath, known }) {
  const location = [file, line].filter(Boolean).join(":")
  const source = modulePath ? ` (from ${modulePath})` : ""
  const description = `${code} ${location}${source}`
  if (known)
    return `KNOWN, external dependency ${known.packageName}: ${description}\n  ${known.reason}`
  return `${OPEN_LABEL}: ${description}\n  ${message}`
}

/** @param {ClassifiedWarning[]} warnings */
function summarizeWarnings(warnings) {
  const knownWarnings = warnings.filter((warning) => warning.known)
  const openCount = warnings.length - knownWarnings.length
  const packageNames = new Set(knownWarnings.map((warning) => warning.known?.packageName))

  const parts = []
  if (openCount > 0) parts.push(`${openCount} open`)
  if (knownWarnings.length > 0) {
    parts.push(`${knownWarnings.length} known from ${[...packageNames].join(", ")}`)
  }
  return `warnings: ${parts.join(", ") || "none"}`
}

module.exports = { classifyWarning, formatWarning, summarizeWarnings }

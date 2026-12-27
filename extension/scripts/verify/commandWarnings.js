// @ts-check
const { stripVTControlCharacters } = require("util")

const OPEN_LABEL = "OPEN"
const WARNING_START_PATTERNS = {
  WEBPACK: /^WARNING in /,
  VITE: /^\(!\) /,
  NODE: /^\(node:\d+\) /,
  NPM: /^npm warn /i,
}

/** @param {string} line */
function isStartOfWarning(line) {
  return Object.values(WARNING_START_PATTERNS).some((pattern) => pattern.test(line))
}

/**
 * @param {string} output
 * @returns {string[]} The first two lines of each warning, because webpack and Vite explain a
 * warning on its second line
 */
function findCommandWarnings(output) {
  const lines = stripVTControlCharacters(output).split(/\r?\n/)
  return lines.flatMap((line, index) => {
    if (!isStartOfWarning(line)) return []

    const nextLine = lines[index + 1]?.trim()
    const hasExplanation = Boolean(nextLine) && !isStartOfWarning(nextLine)
    const warning = `${OPEN_LABEL}: ${line.trim()}`
    return [hasExplanation ? `${warning}\n  ${nextLine}` : warning]
  })
}

module.exports = { findCommandWarnings, OPEN_LABEL }

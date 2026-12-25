// @ts-check
/**
 * Usage, from a directory that has @playwright/test installed:
 *   node can-browsers-start.mjs <chromium|firefox|webkit>[:channel] ...
 *
 * CI only runs `playwright install-deps` (apt-get) if this exits with a failure.
 */
import { createRequire } from "node:module"
import path from "node:path"

/** @typedef {{ launch(options: { channel?: string }): Promise<{ close(): Promise<void> }> }} BrowserType */
/** @typedef {{ browser: string, startError?: string }} StartAttempt */

const CHANNEL_SEPARATOR = ":"
const EXIT_CODE_ALL_BROWSERS_START = 0
const EXIT_CODE_BROWSER_DOES_NOT_START = 1

const requireFromWorkingDirectory = createRequire(path.join(process.cwd(), "package.json"))
/** @type {Record<string, BrowserType>} */
const playwright = requireFromWorkingDirectory("@playwright/test")

/**
 * @param {string} browser
 * @returns {Promise<StartAttempt>}
 */
async function attemptStart(browser) {
  const [browserName, channel] = browser.split(CHANNEL_SEPARATOR)
  try {
    const instance = await playwright[browserName].launch({ channel })
    await instance.close()
    return { browser }
  } catch (error) {
    return { browser, startError: String(error) }
  }
}

/** @param {StartAttempt} attempt */
function describeAttempt({ browser, startError }) {
  if (startError) {
    return `${browser} does not start: ${startError}`
  }
  return `${browser} starts`
}

const browsers = process.argv.slice(2)
const attempts = await Promise.all(browsers.map(attemptStart))
console.log(attempts.map(describeAttempt).join("\n"))

const hasBrowsers = attempts.length > 0
const canAllBrowsersStart = hasBrowsers && attempts.every((attempt) => !attempt.startError)
process.exit(canAllBrowsersStart ? EXIT_CODE_ALL_BROWSERS_START : EXIT_CODE_BROWSER_DOES_NOT_START)

/**
 * Exits with 0 if every given Playwright browser starts on this machine, with 1 otherwise.
 *
 * Usage, from a directory that has @playwright/test installed:
 *   node can-browsers-start.mjs <chromium|firefox|webkit>[:channel] ...
 *
 * CI uses it to skip `playwright install-deps` (an apt-get run of 10 to 30 seconds) on runner
 * images that already ship the system packages. If a browser does not start, the workflow
 * installs the packages as before.
 */
import { createRequire } from "node:module"
import path from "node:path"

const CHANNEL_SEPARATOR = ":"
const EXIT_CODE_BROWSER_DOES_NOT_START = 1

const requireFromWorkingDirectory = createRequire(path.join(process.cwd(), "package.json"))
const playwright = requireFromWorkingDirectory("@playwright/test")

async function canBrowserStart(browser) {
  const [browserName, channel] = browser.split(CHANNEL_SEPARATOR)
  try {
    const instance = await playwright[browserName].launch({ channel })
    await instance.close()
    console.log(`${browser} starts`)
    return true
  } catch (error) {
    console.log(`${browser} does not start: ${error.message}`)
    return false
  }
}

const browsers = process.argv.slice(2)
const startResults = await Promise.all(browsers.map(canBrowserStart))
const canAllBrowsersStart = browsers.length > 0 && startResults.every(Boolean)

process.exit(canAllBrowsersStart ? 0 : EXIT_CODE_BROWSER_DOES_NOT_START)

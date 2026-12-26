import { rmSync } from "node:fs"
import path from "node:path"

const WEB_EXT_TARGET_CHROMIUM = "chromium"
const WEB_EXT_TARGET_FIREFOX = "firefox-desktop"
const FIREFOX_NIGHTLY_BINARY = "nightly"
const CHROMIUM_FLAG_HIDING_RESTORE_PAGES_PROMPT = "--hide-crash-restore-bubble"
const CHROMIUM_SERVICE_WORKER_DIRECTORY = "Default/Service Worker"

function createChromiumArguments(profileDirectory) {
  return [
    `--target=${WEB_EXT_TARGET_CHROMIUM}`,
    `--chromium-profile=${profileDirectory}`,
    "--keep-profile-changes",
    `--arg=${CHROMIUM_FLAG_HIDING_RESTORE_PAGES_PROMPT}`,
  ]
}

// Chromium keeps the background script of an extension in its profile and only replaces it when
// the extension is reloaded or its version changes. A build made while the browser was closed
// would otherwise run with the popup and content scripts of today and the background script of
// the last reload.
function removeCachedChromiumBackgroundScript(profileDirectory) {
  const serviceWorkerDirectory = path.join(profileDirectory, CHROMIUM_SERVICE_WORKER_DIRECTORY)
  rmSync(serviceWorkerDirectory, { recursive: true, force: true })
}

function keepFirefoxProfile() {}

function createFirefoxArguments(profileDirectory) {
  return [
    `--target=${WEB_EXT_TARGET_FIREFOX}`,
    `--firefox-profile=${profileDirectory}`,
    "--keep-profile-changes",
    "--browser-console",
  ]
}

function createFirefoxNightlyArguments(profileDirectory) {
  return [...createFirefoxArguments(profileDirectory), `--firefox=${FIREFOX_NIGHTLY_BINARY}`]
}

const DEV_BROWSERS = {
  chrome: {
    buildTarget: "chrome",
    createWebExtArguments: createChromiumArguments,
    prepareProfile: removeCachedChromiumBackgroundScript,
  },
  firefox: {
    buildTarget: "firefox",
    createWebExtArguments: createFirefoxArguments,
    prepareProfile: keepFirefoxProfile,
  },
  "firefox-nightly": {
    buildTarget: "firefox",
    createWebExtArguments: createFirefoxNightlyArguments,
    prepareProfile: keepFirefoxProfile,
  },
}

export function findDevBrowser(browserName) {
  const devBrowser = DEV_BROWSERS[browserName]
  if (devBrowser === undefined) {
    const supportedBrowserNames = Object.keys(DEV_BROWSERS).join(", ")
    throw new Error(`Unknown browser "${browserName}". Use one of: ${supportedBrowserNames}`)
  }
  return devBrowser
}

const WEB_EXT_TARGET_CHROMIUM = "chromium"
const WEB_EXT_TARGET_FIREFOX = "firefox-desktop"
const FIREFOX_NIGHTLY_BINARY = "nightly"
const CHROMIUM_FLAG_HIDING_RESTORE_PAGES_PROMPT = "--hide-crash-restore-bubble"

function createChromiumArguments(profileDirectory) {
  return [
    `--target=${WEB_EXT_TARGET_CHROMIUM}`,
    `--chromium-profile=${profileDirectory}`,
    "--keep-profile-changes",
    `--arg=${CHROMIUM_FLAG_HIDING_RESTORE_PAGES_PROMPT}`,
  ]
}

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
  chrome: { buildTarget: "chrome", createWebExtArguments: createChromiumArguments },
  firefox: { buildTarget: "firefox", createWebExtArguments: createFirefoxArguments },
  "firefox-nightly": {
    buildTarget: "firefox",
    createWebExtArguments: createFirefoxNightlyArguments,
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

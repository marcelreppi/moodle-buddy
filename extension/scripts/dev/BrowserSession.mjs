import { spawn } from "node:child_process"
import { mkdirSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"

const require = createRequire(import.meta.url)

const WEB_EXT_PACKAGE_ENTRY = "web-ext"
const WEB_EXT_EXECUTABLE_FROM_PACKAGE_ENTRY = "bin/web-ext.js"

export function runBrowserUntilClosed({
  devBrowser,
  extensionDirectory,
  profileDirectory,
  startUrl,
}) {
  mkdirSync(profileDirectory, { recursive: true })
  devBrowser.prepareProfile(profileDirectory)

  const webExtArguments = createWebExtArguments({
    devBrowser,
    extensionDirectory,
    profileDirectory,
    startUrl,
  })
  const webExtProcess = spawn(process.execPath, [findWebExtExecutable(), ...webExtArguments], {
    stdio: "inherit",
  })
  return new Promise((resolve) => webExtProcess.once("exit", resolve))
}

function findWebExtExecutable() {
  const webExtPackageDirectory = path.dirname(require.resolve(WEB_EXT_PACKAGE_ENTRY))
  return path.join(webExtPackageDirectory, WEB_EXT_EXECUTABLE_FROM_PACKAGE_ENTRY)
}

function createWebExtArguments({ devBrowser, extensionDirectory, profileDirectory, startUrl }) {
  const webExtArguments = [
    "run",
    `--source-dir=${extensionDirectory}`,
    ...devBrowser.createWebExtArguments(profileDirectory),
  ]
  if (startUrl !== undefined) {
    webExtArguments.push(`--start-url=${startUrl}`)
  }
  return webExtArguments
}

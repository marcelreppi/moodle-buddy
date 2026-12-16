#!/usr/bin/env node
import path from "node:path"
import { fileURLToPath } from "node:url"

import { BrowserSession } from "./BrowserSession.mjs"
import { findDevBrowser } from "./devBrowsers.mjs"
import { ExtensionBuildWatcher } from "./ExtensionBuildWatcher.mjs"

const DEV_PROFILES_DIRECTORY = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../.dev-profiles"
)
const INTERRUPT_SIGNALS = ["SIGINT", "SIGTERM"]

const [browserName, startUrl] = process.argv.slice(2)
const devBrowser = findDevBrowser(browserName)

const extensionBuildWatcher = new ExtensionBuildWatcher(devBrowser.buildTarget)
const browserSession = new BrowserSession({
  devBrowser,
  extensionDirectory: extensionBuildWatcher.buildDirectory,
  profileDirectory: path.join(DEV_PROFILES_DIRECTORY, browserName),
  startUrl,
})

function letBrowserSessionHandleInterrupts() {
  for (const interruptSignal of INTERRUPT_SIGNALS) {
    process.on(interruptSignal, () => {})
  }
}

await extensionBuildWatcher.waitForFirstSuccessfulBuild()
letBrowserSessionHandleInterrupts()
const browserExitCode = await browserSession.runUntilBrowserCloses()
await extensionBuildWatcher.close()
process.exit(browserExitCode ?? 0)

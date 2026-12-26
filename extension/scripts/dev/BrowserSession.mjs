import { spawn } from "node:child_process"
import { mkdirSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"

const require = createRequire(import.meta.url)

const WEB_EXT_PACKAGE_ENTRY = "web-ext"
const WEB_EXT_EXECUTABLE_FROM_PACKAGE_ENTRY = "bin/web-ext.js"

export class BrowserSession {
  #devBrowser
  #extensionDirectory
  #profileDirectory
  #startUrl

  constructor({ devBrowser, extensionDirectory, profileDirectory, startUrl }) {
    this.#devBrowser = devBrowser
    this.#extensionDirectory = extensionDirectory
    this.#profileDirectory = profileDirectory
    this.#startUrl = startUrl
  }

  runUntilBrowserCloses() {
    mkdirSync(this.#profileDirectory, { recursive: true })
    this.#devBrowser.prepareProfile(this.#profileDirectory)

    const webExtProcess = spawn(
      process.execPath,
      [this.#findWebExtExecutable(), ...this.#createWebExtArguments()],
      { stdio: "inherit" }
    )
    return new Promise((resolve) => webExtProcess.once("exit", resolve))
  }

  #findWebExtExecutable() {
    const webExtPackageDirectory = path.dirname(require.resolve(WEB_EXT_PACKAGE_ENTRY))
    return path.join(webExtPackageDirectory, WEB_EXT_EXECUTABLE_FROM_PACKAGE_ENTRY)
  }

  #createWebExtArguments() {
    const webExtArguments = [
      "run",
      `--source-dir=${this.#extensionDirectory}`,
      ...this.#devBrowser.createWebExtArguments(this.#profileDirectory),
    ]
    if (this.#startUrl !== undefined) webExtArguments.push(`--start-url=${this.#startUrl}`)
    return webExtArguments
  }
}

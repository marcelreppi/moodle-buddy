import { spawn, type ChildProcess } from "node:child_process"
import { once } from "node:events"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { firefox } from "@playwright/test"

import { BidiConnection } from "./bidi"

const START_TIMEOUT_MS = 90_000
const EXTENSION_UUID = "3d9d7a2e-5f64-4c1b-9f2c-7f6f0a1b2c3d"
const EXTENSION_ORIGIN = `moz-extension://${EXTENSION_UUID}`
const LISTENING_REGEX = /WebDriver BiDi listening on (ws:\/\/\S+)/

const DOWNLOAD_TO_CUSTOM_FOLDER = 2
const MANUAL_PROXY = 1

function getExtensionId(extensionDir: string): string {
  const manifest = JSON.parse(fs.readFileSync(path.join(extensionDir, "manifest.json"), "utf8"))
  return manifest.browser_specific_settings.gecko.id
}

function getPreferences(extensionId: string, serverPort: number, downloadsDir: string) {
  return {
    // Firefox normally gives the pages of an extension a random address
    "extensions.webextensions.uuids": JSON.stringify({ [extensionId]: EXTENSION_UUID }),
    // Every host name leads to the fake server of the test. HTTPS cannot succeed.
    "network.proxy.type": MANUAL_PROXY,
    "network.proxy.http": "127.0.0.1",
    "network.proxy.http_port": serverPort,
    "network.proxy.ssl": "127.0.0.1",
    "network.proxy.ssl_port": serverPort,
    "network.captive-portal-service.enabled": false,
    "network.connectivity-service.enabled": false,
    // Grants the permissions the extension asks for without a dialog
    "extensions.webextOptionalPermissionPrompts": false,
    "browser.download.folderList": DOWNLOAD_TO_CUSTOM_FOLDER,
    "browser.download.dir": downloadsDir,
  }
}

function writePreferences(profileDir: string, preferences: Record<string, unknown>): void {
  const lines = Object.entries(preferences).map(
    ([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});`
  )
  fs.writeFileSync(path.join(profileDir, "user.js"), lines.join("\n"))
}

function waitForBidiAddress(browser: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let output = ""
    const fail = (reason: string) => reject(new Error(`Firefox ${reason}\n${output}`))
    const timer = setTimeout(() => fail("did not start in time"), START_TIMEOUT_MS)
    browser.on("error", reject)
    browser.on("exit", (code) => fail(`exited with ${code}`))
    browser.stderr?.on("data", (chunk) => {
      output += chunk
      const address = output.match(LISTENING_REGEX)?.[1]
      if (address === undefined) return

      clearTimeout(timer)
      resolve(address)
    })
  })
}

/** A tab, driven through scripts that run inside its page. */
export class FirefoxTab {
  constructor(
    private bidi: BidiConnection,
    private context: string
  ) {}

  async goto(url: string): Promise<void> {
    await this.bidi.send("browsingContext.navigate", {
      context: this.context,
      url,
      wait: "complete",
    })
  }

  async evaluate<Result, Argument = undefined>(
    pageFunction: (argument: Argument) => Result | Promise<Result>,
    argument?: Argument
  ): Promise<Result> {
    const call = `(${pageFunction})(${JSON.stringify(argument)})`
    const { type, result, exceptionDetails } = await this.bidi.send("script.evaluate", {
      expression: `Promise.resolve(${call}).then((value) => JSON.stringify(value))`,
      target: { context: this.context },
      awaitPromise: true,
    })
    if (type === "exception") {
      throw new Error(exceptionDetails.text)
    }
    return result.value === undefined ? (undefined as Result) : JSON.parse(result.value)
  }

  async text(): Promise<string> {
    return this.evaluate(() => document.body.innerText)
  }

  /** Clicks with the mouse: Firefox lets an extension ask for permissions only after a real click. */
  async clickButton(label: string): Promise<void> {
    const position = await this.evaluate((buttonLabel) => {
      const buttons = [...document.querySelectorAll("button")]
      const button = buttons.find((candidate) => candidate.innerText.trim() === buttonLabel)
      if (button === undefined) throw new Error(`No button "${buttonLabel}"`)
      button.scrollIntoView({ block: "center" })
      const { x, y, width, height } = button.getBoundingClientRect()
      return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) }
    }, label)
    await this.bidi.send("input.performActions", {
      context: this.context,
      actions: [
        {
          type: "pointer",
          id: "mouse",
          actions: [
            { type: "pointerMove", ...position },
            { type: "pointerDown", button: 0 },
            { type: "pointerUp", button: 0 },
          ],
        },
      ],
    })
  }
}

/**
 * A Firefox with a fresh profile and the extension installed. Playwright can only load extensions
 * into Chromium, so it provides the browser here and Firefox's own remote protocol does the rest.
 */
export class Firefox {
  private constructor(
    private browser: ChildProcess,
    private profileDir: string,
    private bidi: BidiConnection
  ) {}

  static async start(
    extensionDir: string,
    serverPort: number,
    downloadsDir: string
  ): Promise<Firefox> {
    const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "moodle-buddy-firefox-"))
    const extensionId = getExtensionId(extensionDir)
    writePreferences(profileDir, getPreferences(extensionId, serverPort, downloadsDir))

    const browser = spawn(
      process.env.MB_FIREFOX ?? firefox.executablePath(),
      ["--headless", "--no-remote", "--profile", profileDir, "--remote-debugging-port", "0"],
      {
        // Without it the protocol refuses to open pages of the extension
        env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" },
        stdio: ["ignore", "ignore", "pipe"],
      }
    )

    // A test that runs into its timeout is ended without cleaning up
    process.once("exit", () => browser.kill("SIGKILL"))

    try {
      const address = await waitForBidiAddress(browser)
      const bidi = await BidiConnection.connect(`${address}/session`)
      await bidi.send("session.new", { capabilities: {} })
      await bidi.send("webExtension.install", {
        extensionData: { type: "path", path: extensionDir },
      })
      return new Firefox(browser, profileDir, bidi)
    } catch (error) {
      await Firefox.stop(browser, profileDir)
      throw error
    }
  }

  async openTab(url: string): Promise<FirefoxTab> {
    // Playwright's Firefox does not answer when the new tab has to come to the front
    const { context } = await this.bidi.send("browsingContext.create", {
      type: "tab",
      background: true,
    })
    const tab = new FirefoxTab(this.bidi, context)
    await tab.goto(url)
    return tab
  }

  async openExtensionPage(pathInExtension: string): Promise<FirefoxTab> {
    return this.openTab(`${EXTENSION_ORIGIN}/${pathInExtension}`)
  }

  async close(): Promise<void> {
    await Firefox.stop(this.browser, this.profileDir)
  }

  private static async stop(browser: ChildProcess, profileDir: string): Promise<void> {
    const isRunning = browser.exitCode === null && browser.signalCode === null
    if (isRunning && browser.pid !== undefined) {
      const exited = once(browser, "exit")
      browser.kill("SIGKILL")
      await exited
    }
    fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

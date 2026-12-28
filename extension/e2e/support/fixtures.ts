import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { test as base, chromium, expect, type BrowserContext, type Page } from "@playwright/test"

import { Extension, openControlPage } from "./extension"
import { FakeMoodle } from "./fakeMoodle"
import { loadSite, usesDefaultFixtures, type Site } from "./site"

export const EXTENSION_DIR = path.resolve(__dirname, "..", "..", "build-e2e")

interface Fixtures {
  /** The pages of the fixture directory */
  site: Site
  /** Fake Moodle, fake website and fake backend that the browser of this test talks to */
  moodle: FakeMoodle
  /** Directory of the extension to install. A test that changes the extension needs its own copy. */
  extensionDir: string
  /** Chromium with the extension installed */
  context: BrowserContext
  extension: Extension
  /** Fails the test when a popup threw an error. Tests that provoke errors can switch it off. */
  failOnPopupErrors: boolean
  /**
   * Hosts that do not lead to the fake server, as rules for Chromium's host resolver,
   * e.g. `MAP moodle.example.edu 127.0.0.1:18080`.
   */
  hostRules: string[]
}

/**
 * In a production build the extension opens the install page of its website when it is installed.
 * The page cannot load in the test browser, so the tab is found through the extension API.
 */
async function closeInstallPage(controlPage: Page): Promise<string | undefined> {
  let installPageUrl: string | undefined
  await expect
    .poll(async () => {
      installPageUrl = await controlPage.evaluate(async () => {
        const tabs = await chrome.tabs.query({})
        const installTab = tabs.find((tab) =>
          (tab.pendingUrl ?? tab.url ?? "").startsWith("https://moodlebuddy.com/install")
        )
        if (installTab?.id === undefined) return undefined

        await chrome.tabs.remove(installTab.id)
        return installTab.pendingUrl ?? installTab.url
      })
      return installPageUrl
    })
    .toBeDefined()
  return installPageUrl
}

export const test = base.extend<Fixtures>({
  site: async ({}, use) => {
    await use(loadSite())
  },

  moodle: async ({ site }, use) => {
    const moodle = await FakeMoodle.start(site)
    await use(moodle)
    await moodle.stop()
    // The pages of this repository load nothing from other hosts, so any such request would come
    // from the extension. Pages saved from a real Moodle embed images and fonts from anywhere.
    if (usesDefaultFixtures()) {
      expect(moodle.unexpectedRequests, "requests to hosts outside of the test setup").toEqual([])
    }
  },

  hostRules: [[], { option: true }],

  extensionDir: async ({}, use) => {
    await use(EXTENSION_DIR)
  },

  context: async (
    { moodle, headless, hostRules, deviceScaleFactor, extensionDir },
    use,
    testInfo
  ) => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "moodle-buddy-e2e-"))
    const downloadsDir = testInfo.outputPath("downloads")
    fs.mkdirSync(downloadsDir, { recursive: true })

    // Let Chrome save downloads like it does for a user: without a prompt, into one directory,
    // under the file names and folders that the extension asked for
    fs.mkdirSync(path.join(userDataDir, "Default"), { recursive: true })
    fs.writeFileSync(
      path.join(userDataDir, "Default", "Preferences"),
      JSON.stringify({
        download: { default_directory: downloadsDir, prompt_for_download: false },
      })
    )

    const context = await chromium.launchPersistentContext(userDataDir, {
      // Extensions need the full browser: the headless shell cannot load them
      channel: "chromium",
      deviceScaleFactor,
      headless,
      args: [
        `--disable-extensions-except=${extensionDir}`,
        `--load-extension=${extensionDir}`,
        // Lets a test replace the installed extension with a newer version
        "--enable-unsafe-extension-debugging",
        // Every other host name leads to the fake server of this test. Nothing reaches the
        // internet. The first rule that matches a host wins.
        `--host-resolver-rules=${[...hostRules, `MAP * 127.0.0.1:${moodle.port}`].join(", ")}`,
      ],
    })

    // Playwright normally takes over downloads and stores them under random names. Hand them
    // back to Chrome so that the download directory looks like the one of a user.
    const cdp = await context.newCDPSession(context.pages()[0])
    await cdp.send("Browser.setDownloadBehavior", { behavior: "default" })
    await cdp.detach()

    await use(context)

    await context.close()
    fs.rmSync(userDataDir, { recursive: true, force: true })
  },

  failOnPopupErrors: [true, { option: true }],

  extension: async ({ context, failOnPopupErrors }, use, testInfo) => {
    const serviceWorker =
      context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"))
    const extensionId = new URL(serviceWorker.url()).host

    const controlPage = await openControlPage(context.pages()[0], extensionId)

    // On installation the extension fills its storage and opens a page of its website
    await expect
      .poll(() => controlPage.evaluate(() => chrome.storage.local.get("options")))
      .toHaveProperty("options")
    const installPageUrl = await closeInstallPage(controlPage)

    const extension = new Extension(
      context,
      extensionId,
      controlPage,
      testInfo.outputPath("downloads"),
      installPageUrl
    )
    await use(extension)

    if (failOnPopupErrors) {
      expect(extension.popupErrors, "errors thrown in the popup").toEqual([])
    }
  },
})

export { expect }

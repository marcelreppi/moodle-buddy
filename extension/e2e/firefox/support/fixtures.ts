import fs from "node:fs"
import path from "node:path"

import { test as base, expect } from "@playwright/test"

import type { ExtensionStorage } from "../../../src/types"
import { FakeMoodle } from "../../support/fakeMoodle"
import { MOODLE_ORIGIN, loadSite } from "../../support/site"
import { Firefox, type FirefoxTab } from "./firefox"

export const FIREFOX_EXTENSION_DIR = path.resolve(__dirname, "../../../dist/e2e-firefox")

const INSTALL_PAGE = "https://moodlebuddy.com/install"

export class FirefoxExtension {
  constructor(
    private firefox: Firefox,
    /** Extension page that stays open so that tests can call `chrome.*` APIs */
    private controlPage: FirefoxTab,
    readonly downloadsDir: string
  ) {}

  async storage(): Promise<ExtensionStorage> {
    return this.controlPage.evaluate(() => chrome.storage.local.get()) as Promise<ExtensionStorage>
  }

  async hasOpenedInstallPage(): Promise<boolean> {
    const urls = await this.controlPage.evaluate(async () => {
      const tabs = await chrome.tabs.query({})
      return tabs.map((tab) => tab.url ?? "")
    })
    return urls.some((url) => url.startsWith(INSTALL_PAGE))
  }

  async openPopupOn(moodlePath: string): Promise<FirefoxTab> {
    const url = new URL(moodlePath, MOODLE_ORIGIN).href
    await this.firefox.openTab(url)
    const tabId = await this.getTabId(url)
    await this.waitForContentScript(tabId)
    return this.firefox.openExtensionPage(`popup/index.html?tabId=${tabId}`)
  }

  async openConsentPage(): Promise<FirefoxTab> {
    return this.firefox.openExtensionPage("pages/consent/consent.html")
  }

  private async getTabId(url: string): Promise<number> {
    const tabId = await this.controlPage.evaluate(async (tabUrl) => {
      const tabs = await chrome.tabs.query({})
      return tabs.find((tab) => tab.url === tabUrl)?.id
    }, url)
    if (tabId === undefined) throw new Error(`No tab shows ${url}`)
    return tabId
  }

  private async waitForContentScript(tabId: number): Promise<void> {
    const isListening = () =>
      this.controlPage.evaluate(
        (id) =>
          chrome.tabs.sendMessage(id, { command: "E2E_PING" }).then(
            () => true,
            () => false
          ),
        tabId
      )
    await expect.poll(isListening, { message: "content script" }).toBe(true)
  }
}

interface Fixtures {
  moodle: FakeMoodle
  extension: FirefoxExtension
}

export const test = base.extend<Fixtures>({
  moodle: async ({}, use) => {
    const moodle = await FakeMoodle.start(loadSite())
    await use(moodle)
    await moodle.stop()
  },

  extension: async ({ moodle }, use, testInfo) => {
    const downloadsDir = testInfo.outputPath("downloads")
    fs.mkdirSync(downloadsDir, { recursive: true })
    const firefox = await Firefox.start(FIREFOX_EXTENSION_DIR, moodle.port, downloadsDir)
    try {
      const controlPage = await firefox.openExtensionPage("pages/legal/legal.html")
      await use(new FirefoxExtension(firefox, controlPage, downloadsDir))
    } finally {
      await firefox.close()
    }
  },
})

export { expect }

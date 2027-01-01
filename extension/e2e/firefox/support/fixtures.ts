import fs from "node:fs"
import path from "node:path"

import { test as base, expect } from "@playwright/test"

import { COMMANDS } from "../../../src/shared/constants"
import type { DownloadProgressMessage, ExtensionStorage, Message } from "../../../src/types"
import { FakeMoodle } from "../../support/fakeMoodle"
import { MOODLE_ORIGIN, loadSite } from "../../support/site"
import { EXTENSION_ORIGIN, Firefox, type FirefoxTab } from "./firefox"

export const FIREFOX_EXTENSION_DIR = path.resolve(__dirname, "../../../dist/e2e-firefox")

export const UPDATE_PAGE_PATH = "pages/update/update.html"
export const CONSENT_PAGE_PATH = "pages/consent/consent.html"

const CONTROL_PAGE_PATH = "pages/legal/legal.html"
const POPUP_PAGE_PATH = "popup/index.html"
const INSTALL_PAGE = "https://moodlebuddy.com/install"
const MANIFEST_FILE_NAME = "manifest.json"
const E2E_PING_COMMAND = "E2E_PING"
const DOCUMENT_READY_STATE_COMPLETE = "complete"
const CONSENT_QUESTION_SELECTOR = "#question"
const CONSENT_CHOICE_BUTTON_SELECTOR = "[data-choice]"

interface ControlWindow extends Window {
  __mbMessages?: Message[]
}

function isDownloadProgressMessage(message: Message): message is DownloadProgressMessage {
  return message.command === COMMANDS.DOWNLOAD_PROGRESS
}

export function writeManifestVersion(extensionDir: string, version: string): void {
  const manifestPath = path.join(extensionDir, MANIFEST_FILE_NAME)
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"))
  fs.writeFileSync(manifestPath, JSON.stringify({ ...manifest, version }))
}

async function openControlPage(firefox: Firefox): Promise<FirefoxTab> {
  const controlPage = await firefox.openExtensionPage(CONTROL_PAGE_PATH)
  await controlPage.evaluate(() => {
    const recordedMessages: Message[] = []
    ;(window as ControlWindow).__mbMessages = recordedMessages
    chrome.runtime.onMessage.addListener((message: Message) => {
      recordedMessages.push(message)
    })
  })
  return controlPage
}

export class FirefoxExtension {
  constructor(
    private firefox: Firefox,
    private controlPage: FirefoxTab,
    readonly downloadsDir: string
  ) {}

  url(pathInExtension: string): string {
    return `${EXTENSION_ORIGIN}/${pathInExtension.replace(/^\//, "")}`
  }

  async storage(): Promise<ExtensionStorage> {
    return this.controlPage.evaluate(() => chrome.storage.local.get()) as Promise<ExtensionStorage>
  }

  async replaceStorage(storage: object): Promise<void> {
    await this.controlPage.evaluate(async (values) => {
      await chrome.storage.local.clear()
      await chrome.storage.local.set(values)
    }, storage)
  }

  async removeFromStorage(key: keyof ExtensionStorage): Promise<void> {
    await this.controlPage.evaluate((name) => chrome.storage.local.remove(name), key)
  }

  async downloadProgressMessages(): Promise<DownloadProgressMessage[]> {
    const recordedMessages = await this.controlPage.evaluate(
      () => (window as ControlWindow).__mbMessages ?? []
    )
    return recordedMessages.filter(isDownloadProgressMessage)
  }

  async tabUrls(): Promise<string[]> {
    return this.controlPage.evaluate(async () => {
      const tabs = await chrome.tabs.query({})
      return tabs.map((tab) => tab.url ?? "")
    })
  }

  async hasOpenedInstallPage(): Promise<boolean> {
    const urls = await this.tabUrls()
    return urls.some((url) => url.startsWith(INSTALL_PAGE))
  }

  async hasOpenedExtensionPage(pathInExtension: string): Promise<boolean> {
    const targetUrl = this.url(pathInExtension)
    const urls = await this.tabUrls()
    return urls.includes(targetUrl)
  }

  async findExtensionTab(pathInExtension: string): Promise<FirefoxTab | undefined> {
    const targetUrl = this.url(pathInExtension)
    return this.firefox.findTab((url) => url === targetUrl)
  }

  async badgeText(moodlePath?: string): Promise<string> {
    const tabId =
      moodlePath === undefined
        ? undefined
        : await this.getTabId(new URL(moodlePath, MOODLE_ORIGIN).href)
    return this.controlPage.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId)
  }

  async downloadStates(): Promise<string[]> {
    return this.controlPage.evaluate(async () => {
      const downloads = await chrome.downloads.search({})
      return downloads.map((download) => download.state)
    })
  }

  async update(extensionDir: string, version: string): Promise<void> {
    writeManifestVersion(extensionDir, version)

    await this.firefox.installExtension(extensionDir)
    this.controlPage = await openControlPage(this.firefox)
  }

  async openPopupOn(moodlePath: string): Promise<FirefoxTab> {
    const url = new URL(moodlePath, MOODLE_ORIGIN).href
    await this.firefox.openTab(url)
    const tabId = await this.getTabId(url)
    await this.waitForContentScript(tabId)
    return this.firefox.openExtensionPage(`${POPUP_PAGE_PATH}?tabId=${tabId}`)
  }

  async openConsentPage(): Promise<FirefoxTab> {
    const consentTab = await this.firefox.openExtensionPage(CONSENT_PAGE_PATH)
    await this.waitForConsentPageReady(consentTab)
    return consentTab
  }

  async waitForConsentTab(): Promise<FirefoxTab> {
    let consentTab: FirefoxTab | undefined
    await expect
      .poll(
        async () => {
          consentTab = await this.findExtensionTab(CONSENT_PAGE_PATH)
          return consentTab !== undefined
        },
        { message: "consent tab" }
      )
      .toBe(true)
    await this.waitForConsentPageReady(consentTab!)
    return consentTab!
  }

  private async waitForConsentPageReady(consentTab: FirefoxTab): Promise<void> {
    const isConsentFormVisible = () =>
      consentTab
        .evaluate(
          ({ readyStateComplete, questionSelector, choiceButtonSelector }) => {
            if (document.readyState !== readyStateComplete) {
              return false
            }
            const questionSection = document.querySelector<HTMLElement>(questionSelector)
            if (questionSection === null || questionSection.hidden) {
              return false
            }
            const choiceButtons = [
              ...questionSection.querySelectorAll<HTMLButtonElement>(choiceButtonSelector),
            ]
            const hasVisibleChoices =
              choiceButtons.length > 0 &&
              choiceButtons.every((button) => {
                const { width, height } = button.getBoundingClientRect()
                return width > 0 && height > 0
              })
            return hasVisibleChoices
          },
          {
            readyStateComplete: DOCUMENT_READY_STATE_COMPLETE,
            questionSelector: CONSENT_QUESTION_SELECTOR,
            choiceButtonSelector: CONSENT_CHOICE_BUTTON_SELECTOR,
          }
        )
        .catch(() => false)
    await expect.poll(isConsentFormVisible, { message: "consent form visible" }).toBe(true)

    // consent.ts awaits chrome.permissions.getAll() inside init() before attaching click listeners
    await consentTab.evaluate(async () => {
      await chrome.permissions.getAll()
      await new Promise((resolve) => setTimeout(resolve))
    })
  }

  private async getTabId(url: string): Promise<number> {
    const tabId = await this.controlPage.evaluate(async (tabUrl) => {
      const tabs = await chrome.tabs.query({})
      return tabs.find((tab) => tab.url === tabUrl)?.id
    }, url)
    if (tabId === undefined) {
      throw new Error(`No tab shows ${url}`)
    }
    return tabId
  }

  private async waitForContentScript(tabId: number): Promise<void> {
    const isListening = () =>
      this.controlPage.evaluate(
        ({ id, command }) =>
          chrome.tabs.sendMessage(id, { command }).then(
            () => true,
            () => false
          ),
        { id: tabId, command: E2E_PING_COMMAND }
      )
    await expect.poll(isListening, { message: "content script" }).toBe(true)
  }
}

interface Fixtures {
  moodle: FakeMoodle
  extensionDir: string
  extension: FirefoxExtension
}

export const test = base.extend<Fixtures>({
  moodle: async ({}, use) => {
    const moodle = await FakeMoodle.start(loadSite())
    await use(moodle)
    await moodle.stop()
  },

  extensionDir: async ({}, use) => {
    await use(FIREFOX_EXTENSION_DIR)
  },

  extension: async ({ moodle, extensionDir }, use, testInfo) => {
    const downloadsDir = testInfo.outputPath("downloads")
    fs.mkdirSync(downloadsDir, { recursive: true })
    const firefox = await Firefox.start(extensionDir, moodle.port, downloadsDir)
    try {
      const controlPage = await openControlPage(firefox)
      await use(new FirefoxExtension(firefox, controlPage, downloadsDir))
    } finally {
      await firefox.close()
    }
  },
})

export { expect }

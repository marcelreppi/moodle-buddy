import fs from "node:fs"
import path from "node:path"

import { expect, type BrowserContext, type Page } from "@playwright/test"

import type {
  DownloadProgressMessage,
  ExtensionOptions,
  ExtensionStorage,
  Message,
} from "../../src/types"
import { COMMANDS } from "../../src/shared/constants"
import { DASHBOARD } from "./moodleFixture"
import { PopupPage } from "./popup"
import { MOODLE_ORIGIN } from "./site"

/** Lists all files below a directory as sorted paths relative to it. */
export function listFiles(dir: string): string[] {
  return (fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[])
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .map((file) => file.split(path.sep).join("/"))
    .sort()
}

/** Opens an extension page that records the messages of the extension and can call `chrome.*`. */
export async function openControlPage(page: Page, extensionId: string): Promise<Page> {
  await page.addInitScript(() => {
    const messages: unknown[] = []
    ;(window as any).__mbMessages = messages
    chrome.runtime.onMessage.addListener((message) => {
      messages.push(message)
    })
  })
  await page.goto(`chrome-extension://${extensionId}/pages/legal/legal.html`)
  return page
}

/**
 * The loaded extension as the tests see it: its storage, its messages, the files it downloaded
 * and its popup.
 */
export class Extension {
  /** Errors thrown inside popups opened through `openPopup` */
  readonly popupErrors: string[] = []

  constructor(
    readonly context: BrowserContext,
    readonly id: string,
    /** Extension page that stays open so that tests can call `chrome.*` APIs */
    private controlPage: Page,
    readonly downloadsDir: string,
    /** URL of the tab the extension opened when it was installed */
    readonly installPageUrl: string | undefined
  ) {}

  url(pathInExtension: string): string {
    return `chrome-extension://${this.id}/${pathInExtension.replace(/^\//, "")}`
  }

  async storage(): Promise<ExtensionStorage> {
    return this.controlPage.evaluate(() => chrome.storage.local.get()) as Promise<ExtensionStorage>
  }

  async setStorage(values: Partial<ExtensionStorage>): Promise<void> {
    await this.controlPage.evaluate((v) => chrome.storage.local.set(v), values)
  }

  async setOptions(options: Partial<ExtensionOptions>): Promise<void> {
    const { options: current } = await this.storage()
    await this.setStorage({ options: { ...current, ...options } })
  }

  /** Replaces everything in the storage, like a profile that another version has written. */
  async replaceStorage(storage: object): Promise<void> {
    await this.controlPage.evaluate(async (values) => {
      await chrome.storage.local.clear()
      await chrome.storage.local.set(values)
    }, storage)
  }

  async removeFromStorage(key: keyof ExtensionStorage): Promise<void> {
    await this.controlPage.evaluate((name) => chrome.storage.local.remove(name), key)
  }

  /**
   * Installs the extension in the directory again under another version number. The browser
   * treats that like an update from the store: it stops the running extension, closes its
   * pages, leaves the open Moodle tabs alone and reports the update to the new version.
   */
  async update(extensionDir: string, version: string): Promise<void> {
    const manifestPath = path.join(extensionDir, "manifest.json")
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"))
    fs.writeFileSync(manifestPath, JSON.stringify({ ...manifest, version }))

    const browser = this.context.browser()
    if (browser === null) {
      throw new Error("The browser of the test cannot be controlled")
    }
    const session = await browser.newBrowserCDPSession()
    await session.send("Extensions.loadUnpacked", { path: extensionDir })
    await session.detach()
    this.controlPage = await openControlPage(await this.context.newPage(), this.id)
  }

  /**
   * Every message that content scripts and the service worker broadcast through
   * `chrome.runtime.sendMessage` since the browser started.
   */
  async messages(command?: Message["command"]): Promise<any[]> {
    const messages = await this.controlPage.evaluate(() => (window as any).__mbMessages as any[])
    return command ? messages.filter((m) => m.command === command) : messages
  }

  /** Reports the state of a download to the popup like the service worker does. */
  async reportDownloadProgress(progress: Partial<DownloadProgressMessage>): Promise<void> {
    await this.controlPage.evaluate((message) => chrome.runtime.sendMessage(message), {
      command: COMMANDS.DOWNLOAD_PROGRESS,
      id: "",
      courseLink: "",
      courseName: "",
      total: 0,
      completed: 0,
      errors: 0,
      isDone: false,
      ...progress,
    } satisfies DownloadProgressMessage)
  }

  /** Starts a background scan like the "BG Scan" button of the dev tools. */
  async triggerBackgroundScan(): Promise<void> {
    await this.controlPage.evaluate((message) => chrome.runtime.sendMessage(message), {
      command: COMMANDS.BACKGROUND_SCAN,
    } satisfies Message)
  }

  /** Ends the service worker like the browser does while an answer takes too long. */
  async stopServiceWorker(): Promise<void> {
    const cdp = await this.context.newCDPSession(this.controlPage)
    const { targetInfos } = await cdp.send("Target.getTargets")
    const serviceWorker = targetInfos.find((target) => target.type === "service_worker")
    if (!serviceWorker) throw new Error("The service worker is not running")

    await cdp.send("Target.closeTarget", { targetId: serviceWorker.targetId })
    await cdp.detach()
  }

  /** Opens a page of the fake Moodle, e.g. `/course/view.php?id=101`. */
  async openMoodlePage(pathAndQuery: string): Promise<Page> {
    const page = await this.context.newPage()
    await page.goto(new URL(pathAndQuery, MOODLE_ORIGIN).href)
    await this.waitForContentScript(page)
    return page
  }

  /** Loads the page again, like a later visit. */
  async reload(page: Page): Promise<void> {
    await page.reload()
    await this.waitForContentScript(page)
  }

  /**
   * Waits until the content script of a page listens for messages. Chrome injects it some time
   * after the page has loaded; a popup that is opened before that never gets an answer.
   */
  async waitForContentScript(page: Page): Promise<void> {
    const tabId = await this.getTabId(page)
    await expect
      .poll(
        () =>
          this.controlPage.evaluate(
            (id) =>
              chrome.tabs.sendMessage(id, { command: "E2E_PING" }).then(
                () => true,
                () => false
              ),
            tabId
          ),
        { message: `content script in ${page.url()}`, intervals: [50, 100, 250] }
      )
      .toBe(true)
  }

  async getTabId(page: Page): Promise<number> {
    const tabIds = await this.controlPage.evaluate(async (url) => {
      const tabs = await chrome.tabs.query({})
      return tabs.filter((tab) => tab.url === url).map((tab) => tab.id as number)
    }, page.url())

    expect(tabIds, `browser tab showing ${page.url()}`).not.toHaveLength(0)
    return Math.max(...tabIds)
  }

  /** The text on the extension icon for a tab. */
  async badgeText(page?: Page): Promise<string> {
    const tabId = page ? await this.getTabId(page) : undefined
    return this.controlPage.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId)
  }

  /** The background colour of the text on the extension icon as red, green, blue and alpha. */
  async badgeColor(): Promise<number[]> {
    return this.controlPage.evaluate(() => chrome.action.getBadgeBackgroundColor({}))
  }

  /**
   * Opens the popup in a tab of its own and points it at the tab of `page`. Apart from that it is
   * the real popup: same HTML, same bundle, same messaging.
   */
  async openPopup(page: Page): Promise<PopupPage> {
    const tabId = await this.getTabId(page)
    const popup = await this.context.newPage()
    popup.on("pageerror", (error) => this.popupErrors.push(error.message))
    await popup.setViewportSize({ width: 400, height: 700 })
    await popup.goto(this.url(`popup/index.html?tabId=${tabId}`))
    return new PopupPage(popup, this)
  }

  /** First visit of the dashboard: the extension gets to know its courses. */
  async watchDashboardCourses(): Promise<void> {
    const dashboard = await this.openMoodlePage(DASHBOARD)
    const dashboardPopup = await this.openPopup(dashboard)
    await dashboardPopup.waitForCourses()
    await dashboardPopup.page.close()
    await dashboard.close()
  }

  async openOptionsPage(): Promise<Page> {
    const page = await this.context.newPage()
    await page.goto(this.url("pages/options/options.html"))
    return page
  }

  downloadedFiles(): string[] {
    return listFiles(this.downloadsDir)
  }

  /** How the browser describes the state of every download it knows. */
  async downloadStates(): Promise<string[]> {
    return this.controlPage.evaluate(async () => {
      const downloads = await chrome.downloads.search({})
      return downloads.map((download) => download.state)
    })
  }

  readDownload(file: string): string {
    return fs.readFileSync(path.join(this.downloadsDir, file), "utf8")
  }

  /**
   * Asks the browser to download a file under the given name, like the downloader does.
   * Returns the message of the browser when it refuses the name, or null when it accepts it.
   */
  async tryDownload(url: string, filename: string): Promise<string | null> {
    return this.controlPage.evaluate(
      async (download) => {
        try {
          const id = await chrome.downloads.download(download)
          await chrome.downloads.cancel(id).catch(() => {})
          return null
        } catch (err) {
          return err instanceof Error ? err.message : String(err)
        }
      },
      { url, filename }
    )
  }

  /** Waits until exactly these files (relative to the download directory) have been saved. */
  async expectDownloads(expected: string[]): Promise<void> {
    await expect
      .poll(() => this.downloadedFiles(), { message: "files in the download directory" })
      .toEqual([...expected].sort())
  }
}

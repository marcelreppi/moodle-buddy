import { afterEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import { USAGE_DATA_CHOICE, saveUsageDataChoice } from "@shared/firefoxDataConsent"
import logger from "@shared/logger"
import { settle } from "../../../test/settle"

const CONSENT_PAGE = "/pages/consent/consent.html"
const UPDATE_PAGE = "/pages/update/update.html"
const FIREFOX = "moz-extension"
const CHROME = "chrome-extension"
const HIGHLIGHTED_TAB_ID = 42
const MISSING_RECEIVER_ERROR = new Error(
  "Could not establish connection. Receiving end does not exist."
)

type InstalledListener = (details: { reason: string; previousVersion?: string }) => Promise<void>
type HighlightedListener = (highlightInfo: { tabIds: number[] }) => void

const originalChrome = chrome

afterEach(() => {
  vi.unstubAllEnvs()
  vi.stubGlobal("chrome", originalChrome)
  vi.resetModules()
})

async function loadExtension(protocol: string, dataPermissions?: string[]) {
  vi.stubEnv("NODE_ENV", "production")
  const createTab = vi.fn(async (_tab: { url: string }) => undefined)
  const setUninstallURL = vi.fn((_url: string) => undefined)
  const onInstalled = vi.fn((_listener: InstalledListener) => undefined)
  const onHighlighted = vi.fn((_listener: HighlightedListener) => undefined)
  const sendMessage = vi.fn(async (_tabId: number, _message: unknown) => undefined)
  const event = { addListener: vi.fn() }
  vi.stubGlobal("chrome", {
    ...originalChrome,
    permissions: { getAll: async () => ({ data_collection: dataPermissions }) },
    alarms: { onAlarm: event, create: vi.fn() },
    runtime: {
      ...originalChrome.runtime,
      getURL: (path: string) => `${protocol}://test/${path}`,
      onInstalled: { addListener: onInstalled },
      setUninstallURL,
    },
    storage: {
      local: {
        ...originalChrome.storage.local,
        get: vi.fn(async () => ({ browserId: "test" })),
        remove: vi.fn(),
      },
      onChanged: event,
    },
    tabs: {
      create: createTab,
      onHighlighted: { addListener: onHighlighted },
      onUpdated: event,
      sendMessage,
    },
  })
  await import("../extensionListener")

  return {
    install: onInstalled.mock.calls[0][0],
    highlightTab: onHighlighted.mock.calls[0][0],
    sendMessage,
    getOpenedUrls: () => createTab.mock.calls.map(([{ url }]) => url),
    setUninstallURL,
  }
}

describe("pages after an update", () => {
  it.each([
    [FIREFOX, "1.59.0", [UPDATE_PAGE, CONSENT_PAGE]],
    [FIREFOX, "1.9.0", [UPDATE_PAGE, CONSENT_PAGE]],
    [FIREFOX, "1.60.0", [UPDATE_PAGE]],
    [FIREFOX, "1.100.0", [UPDATE_PAGE]],
    [CHROME, "1.59.0", [UPDATE_PAGE]],
  ])("opens in %s after version %s: %j", async (protocol, previousVersion, expectedUrls) => {
    const { install, getOpenedUrls } = await loadExtension(protocol)

    await install({ reason: "update", previousVersion })

    expect(getOpenedUrls()).toEqual(expectedUrls)
  })

  it("asks for no consent after an installation in Firefox", async () => {
    const { install, getOpenedUrls, setUninstallURL } = await loadExtension(FIREFOX, [])

    await install({ reason: "install" })

    expect(getOpenedUrls()).toEqual([
      expect.stringMatching(/^https:\/\/moodlebuddy\.com\/install\?.*browserId=.*informationUrl=/),
    ])
    expect(setUninstallURL).toHaveBeenCalledWith(expect.stringContaining("browserId=test"))
  })
})

describe("pages after an installation", () => {
  it("asks for consent in a Firefox that does not ask itself", async () => {
    const { install, getOpenedUrls } = await loadExtension(FIREFOX)

    await install({ reason: "install" })

    expect(getOpenedUrls()).toEqual([expect.stringContaining("/install?"), CONSENT_PAGE])
  })

  it("does not ask for consent in Chrome", async () => {
    const { install, getOpenedUrls } = await loadExtension(CHROME)

    await install({ reason: "install" })

    expect(getOpenedUrls()).toEqual([expect.stringContaining("/install?")])
  })
})

describe("saveUsageDataChoice", () => {
  function usePermissionAnswer(isAccepted: boolean) {
    const permissions = { request: vi.fn(async () => isAccepted), remove: vi.fn(async () => true) }
    vi.stubGlobal("chrome", { ...originalChrome, permissions })
    return permissions
  }

  it.each([
    [true, USAGE_DATA_CHOICE.WITHOUT_BROWSER_ID],
    [false, USAGE_DATA_CHOICE.NOTHING],
  ])("saves what applies after the answer in Firefox: %s", async (isAccepted, expectedChoice) => {
    usePermissionAnswer(isAccepted)

    const choice = await saveUsageDataChoice(USAGE_DATA_CHOICE.WITHOUT_BROWSER_ID, true)

    expect(choice).toBe(expectedChoice)
    expect(chrome.storage.local.set).toHaveBeenCalledWith({
      firefoxUsageDataChoice: expectedChoice,
    })
  })

  it("removes the permission when the user declines", async () => {
    const { remove, request } = usePermissionAnswer(true)

    await saveUsageDataChoice(USAGE_DATA_CHOICE.NOTHING, true)

    expect(remove).toHaveBeenCalledOnce()
    expect(request).not.toHaveBeenCalled()
  })

  it("does not ask a Firefox that knows no data permissions", async () => {
    const { request } = usePermissionAnswer(false)

    const choice = await saveUsageDataChoice(USAGE_DATA_CHOICE.WITH_BROWSER_ID, false)

    expect(choice).toBe(USAGE_DATA_CHOICE.WITH_BROWSER_ID)
    expect(request).not.toHaveBeenCalled()
  })
})

describe("tab highlight badge sync", () => {
  it("logs a debug message instead of rejecting when the highlighted tab has no receiver", async () => {
    const { highlightTab, sendMessage } = await loadExtension(CHROME)
    sendMessage.mockRejectedValueOnce(MISSING_RECEIVER_ERROR)

    highlightTab({ tabIds: [HIGHLIGHTED_TAB_ID] })
    await settle()

    expect(sendMessage).toHaveBeenCalledWith(HIGHLIGHTED_TAB_ID, {
      command: COMMANDS.ENSURE_CORRECT_BADGE,
    })
    expect(logger.debug).toHaveBeenCalledWith(MISSING_RECEIVER_ERROR)
  })

  it("does nothing when no tab id is highlighted", async () => {
    const { highlightTab, sendMessage } = await loadExtension(CHROME)

    highlightTab({ tabIds: [] })
    await settle()

    expect(sendMessage).not.toHaveBeenCalled()
  })
})

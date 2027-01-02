import { afterEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import type { BackgroundCourseScanMessage, BackgroundCourseScanResultMessage, Message } from "types"

const COURSE_LINK = "https://moodle.example.edu/course/view.php?id=101"
const COURSE_HTML = `<html><body class="logged-in"><a href="/login/logout.php">Log out</a></body></html>`
const BACKGROUND_SCANNER_SCRIPT = "content-scripts/backgroundScanner.js"
const ACTIVE_TAB_ID = 11
const FALLBACK_TAB_ID = 22
const EXPECTED_UPDATES = 2

type MessageListener = (message: Message) => void
type PortMessageListener = (message: BackgroundCourseScanResultMessage) => void
type PortDisconnectListener = () => void

interface MockTab {
  id: number
  active: boolean
}

interface BackgroundScannerHarnessOptions {
  tabs: MockTab[]
  executeScript?: (
    injection: chrome.scripting.ScriptInjection<unknown[], unknown>
  ) => Promise<unknown[]>
  onConnect?: (
    tabId: number,
    postMessage: (result: BackgroundCourseScanResultMessage) => void,
    disconnect: () => void
  ) => void
}

const originalChrome = chrome
const originalFetch = fetch

afterEach(() => {
  vi.stubGlobal("chrome", originalChrome)
  vi.stubGlobal("fetch", originalFetch)
  vi.resetModules()
})

async function setupBackgroundScanner(options: BackgroundScannerHarnessOptions) {
  let messageListener: MessageListener | undefined
  const localStorage: Record<string, unknown> = {
    options: { ...defaultExtensionOptions, enableBackgroundScanning: true },
    lastBackgroundScanMillis: 0,
    backgroundScanNeedsLogin: false,
    overviewCourseLinks: [COURSE_LINK],
  }
  const sessionStorage: Record<string, unknown> = {}

  const executeScript = vi.fn(options.executeScript ?? (async () => []))
  const setBadgeText = vi.fn(async () => undefined)
  const setBadgeBackgroundColor = vi.fn(async () => undefined)
  const connect = vi.fn((tabId: number) => {
    let portMessageListener: PortMessageListener | undefined
    let portDisconnectListener: PortDisconnectListener | undefined
    const emitMessage = (result: BackgroundCourseScanResultMessage) => {
      portMessageListener?.(result)
    }
    const emitDisconnect = () => {
      portDisconnectListener?.()
    }
    return {
      onMessage: {
        addListener: (listener: PortMessageListener) => {
          portMessageListener = listener
        },
      },
      onDisconnect: {
        addListener: (listener: PortDisconnectListener) => {
          portDisconnectListener = listener
        },
      },
      postMessage: vi.fn((_message: BackgroundCourseScanMessage) => {
        options.onConnect?.(tabId, emitMessage, emitDisconnect)
      }),
      disconnect: vi.fn(),
    }
  })

  vi.stubGlobal("chrome", {
    ...originalChrome,
    action: {
      setBadgeText,
      setBadgeBackgroundColor,
    },
    runtime: {
      ...originalChrome.runtime,
      lastError: undefined,
      onMessage: {
        addListener: vi.fn((listener: MessageListener) => {
          messageListener = listener
        }),
      },
    },
    scripting: {
      executeScript,
    },
    storage: {
      local: {
        get: vi.fn(async (keys?: string | string[]) => {
          if (typeof keys === "string") {
            return { [keys]: localStorage[keys] }
          }
          if (Array.isArray(keys)) {
            return Object.fromEntries(keys.map((key) => [key, localStorage[key]]))
          }
          return { ...localStorage }
        }),
        set: vi.fn(async (items: Record<string, unknown>) => {
          Object.assign(localStorage, items)
        }),
      },
      session: {
        get: vi.fn(async (key: string) => ({ [key]: sessionStorage[key] })),
        set: vi.fn(async (items: Record<string, unknown>) => {
          Object.assign(sessionStorage, items)
        }),
      },
    },
    tabs: {
      query: vi.fn(async () => options.tabs),
      connect,
    },
  })

  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      status: 200,
      url: COURSE_LINK,
      text: async () => COURSE_HTML,
    }))
  )

  const module = await import("../backgroundScanner")

  return {
    localStorage,
    executeScript,
    connect,
    setBadgeText,
    stopBackgroundScanning: module.stopBackgroundScanning,
    triggerScan: () => {
      if (!messageListener) {
        throw new Error("Background scanner message listener was not registered")
      }
      messageListener({ command: COMMANDS.BACKGROUND_SCAN })
    },
  }
}

describe("backgroundScanner", () => {
  it("injects the background scanner script before connecting to a tab", async () => {
    const callOrder: string[] = []
    const harness = await setupBackgroundScanner({
      tabs: [{ id: ACTIVE_TAB_ID, active: true }],
      executeScript: async () => {
        callOrder.push("executeScript")
        return []
      },
      onConnect: (_tabId, sendResult) => {
        callOrder.push("connect")
        sendResult({
          command: COMMANDS.BG_COURSE_SCAN_RESULT,
          nUpdates: EXPECTED_UPDATES,
        })
      },
    })

    harness.triggerScan()

    await vi.waitFor(() => {
      expect(harness.localStorage.nUpdates).toBe(EXPECTED_UPDATES)
    })
    expect(harness.executeScript).toHaveBeenCalledWith({
      target: { tabId: ACTIVE_TAB_ID },
      files: [BACKGROUND_SCANNER_SCRIPT],
    })
    expect(harness.connect).toHaveBeenCalledWith(ACTIVE_TAB_ID, {
      name: COMMANDS.BG_COURSE_SCAN,
    })
    expect(callOrder).toEqual(["executeScript", "connect"])
    expect(harness.setBadgeText).toHaveBeenCalledWith({ text: String(EXPECTED_UPDATES) })
  })

  it("falls back to the next open tab when script injection rejects", async () => {
    const harness = await setupBackgroundScanner({
      tabs: [
        { id: ACTIVE_TAB_ID, active: true },
        { id: FALLBACK_TAB_ID, active: false },
      ],
      executeScript: async ({ target }) => {
        if (target.tabId === ACTIVE_TAB_ID) {
          throw new Error("Cannot access contents of url")
        }
        return []
      },
      onConnect: (_tabId, sendResult) => {
        sendResult({
          command: COMMANDS.BG_COURSE_SCAN_RESULT,
          nUpdates: EXPECTED_UPDATES,
        })
      },
    })

    harness.triggerScan()

    await vi.waitFor(() => {
      expect(harness.localStorage.nUpdates).toBe(EXPECTED_UPDATES)
    })
    expect(harness.executeScript).toHaveBeenNthCalledWith(1, {
      target: { tabId: ACTIVE_TAB_ID },
      files: [BACKGROUND_SCANNER_SCRIPT],
    })
    expect(harness.executeScript).toHaveBeenNthCalledWith(2, {
      target: { tabId: FALLBACK_TAB_ID },
      files: [BACKGROUND_SCANNER_SCRIPT],
    })
    expect(harness.connect).toHaveBeenCalledTimes(1)
    expect(harness.connect).toHaveBeenCalledWith(FALLBACK_TAB_ID, {
      name: COMMANDS.BG_COURSE_SCAN,
    })
  })

  it("does not connect to the tab if the scan is aborted while injection is pending", async () => {
    let finishInjection!: () => void
    const pendingInjection = new Promise<unknown[]>((resolve) => {
      finishInjection = () => resolve([])
    })

    const harness = await setupBackgroundScanner({
      tabs: [{ id: ACTIVE_TAB_ID, active: true }],
      executeScript: () => pendingInjection,
    })

    harness.triggerScan()

    await vi.waitFor(() => {
      expect(harness.executeScript).toHaveBeenCalledOnce()
    })

    harness.stopBackgroundScanning()
    finishInjection()
    await Promise.resolve()
    await Promise.resolve()

    expect(harness.connect).not.toHaveBeenCalled()
  })

  it("releases the active scan on abort so a subsequent scan starts before a stuck injection settles", async () => {
    const stuckInjection = new Promise<unknown[]>(() => {})
    let injectionAttempts = 0

    const harness = await setupBackgroundScanner({
      tabs: [{ id: ACTIVE_TAB_ID, active: true }],
      executeScript: () => {
        injectionAttempts++
        if (injectionAttempts === 1) {
          return stuckInjection
        }
        return Promise.resolve([])
      },
      onConnect: (_tabId, sendResult) => {
        sendResult({
          command: COMMANDS.BG_COURSE_SCAN_RESULT,
          nUpdates: EXPECTED_UPDATES,
        })
      },
    })

    harness.triggerScan()
    await vi.waitFor(() => {
      expect(harness.executeScript).toHaveBeenCalledTimes(1)
    })

    harness.stopBackgroundScanning()
    await new Promise((resolve) => setTimeout(resolve))

    harness.triggerScan()

    await vi.waitFor(() => {
      expect(harness.localStorage.nUpdates).toBe(EXPECTED_UPDATES)
    })
    expect(harness.executeScript).toHaveBeenCalledTimes(2)
    expect(harness.connect).toHaveBeenCalledTimes(1)
  })
})

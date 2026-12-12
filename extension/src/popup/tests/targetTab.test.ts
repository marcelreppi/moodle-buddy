import { afterEach, describe, expect, it, vi } from "vitest"

import { getTargetTab, parseTargetTabId, requestTabState } from "../targetTab"

describe("parseTargetTabId", () => {
  it("returns undefined without the parameter", () => {
    expect(parseTargetTabId("")).toBeUndefined()
    expect(parseTargetTabId("?other=1")).toBeUndefined()
  })

  it("reads a numeric tab id", () => {
    expect(parseTargetTabId("?tabId=42")).toBe(42)
    expect(parseTargetTabId("?foo=bar&tabId=7")).toBe(7)
  })

  it("ignores values that are not a plain tab id", () => {
    expect(parseTargetTabId("?tabId=")).toBeUndefined()
    expect(parseTargetTabId("?tabId=-1")).toBeUndefined()
    expect(parseTargetTabId("?tabId=1.5")).toBeUndefined()
    expect(parseTargetTabId("?tabId=abc")).toBeUndefined()
  })
})

describe("getTargetTab", () => {
  const activeTab = { id: 1 } as chrome.tabs.Tab
  const requestedTab = { id: 42 } as chrome.tabs.Tab
  const originalChrome = chrome

  function stubTabs(get: (tabId: number) => Promise<chrome.tabs.Tab>) {
    const tabs = { get: vi.fn(get), query: vi.fn().mockResolvedValue([activeTab]) }
    vi.stubGlobal("chrome", { ...originalChrome, tabs })
    return tabs
  }

  afterEach(() => {
    vi.stubGlobal("chrome", originalChrome)
  })

  it("uses the active tab when the popup is opened without a tab id", async () => {
    const tabs = stubTabs(async () => requestedTab)

    expect(await getTargetTab("")).toBe(activeTab)
    expect(tabs.get).not.toHaveBeenCalled()
    expect(tabs.query).toHaveBeenCalledWith({ active: true, currentWindow: true })
  })

  it("uses the tab from the tabId query parameter", async () => {
    const tabs = stubTabs(async () => requestedTab)

    expect(await getTargetTab("?tabId=42")).toBe(requestedTab)
    expect(tabs.get).toHaveBeenCalledWith(42)
    expect(tabs.query).not.toHaveBeenCalled()
  })

  it("falls back to the active tab when the requested tab does not exist", async () => {
    stubTabs(async () => {
      throw new Error("No tab with id: 42.")
    })

    expect(await getTargetTab("?tabId=42")).toBe(activeTab)
  })
})

describe("requestTabState", () => {
  const originalChrome = chrome
  const noReceiver = new Error("Could not establish connection. Receiving end does not exist.")

  function stubTabs(sendMessage: () => Promise<unknown>, statuses: string[]) {
    const tabs = {
      sendMessage: vi.fn(sendMessage),
      get: vi.fn(async () => ({ id: 42, status: statuses.shift() ?? "complete" })),
    }
    vi.stubGlobal("chrome", { ...originalChrome, tabs })
    return tabs
  }

  afterEach(() => {
    vi.stubGlobal("chrome", originalChrome)
  })

  it("asks the content script of the tab for the state", async () => {
    const tabs = stubTabs(async () => undefined, [])

    expect(await requestTabState(42, 0)).toBe(true)
    expect(tabs.sendMessage).toHaveBeenCalledTimes(1)
    expect(tabs.sendMessage).toHaveBeenCalledWith(42, { command: "GET_STATE" })
  })

  it("reports a tab without a content script", async () => {
    const tabs = stubTabs(async () => {
      throw noReceiver
    }, ["complete"])

    expect(await requestTabState(42, 0)).toBe(false)
    // Asked once more, in case the content script was just about to start
    expect(tabs.sendMessage).toHaveBeenCalledTimes(2)
  })

  it("waits for the content script of a page that is still loading", async () => {
    let attempts = 0
    const tabs = stubTabs(async () => {
      attempts += 1
      if (attempts < 4) throw noReceiver
    }, ["loading", "loading", "loading"])

    expect(await requestTabState(42, 0)).toBe(true)
    expect(tabs.sendMessage).toHaveBeenCalledTimes(4)
  })

  it("gives up on a page that never finishes loading", async () => {
    const tabs = stubTabs(async () => {
      throw noReceiver
    }, [])
    tabs.get.mockResolvedValue({ id: 42, status: "loading" })

    expect(await requestTabState(42, 0, 5)).toBe(false)
    expect(tabs.sendMessage).toHaveBeenCalledTimes(5)
  })

  it("reports a tab that was closed in the meantime", async () => {
    const tabs = stubTabs(async () => {
      throw noReceiver
    }, [])
    tabs.get.mockRejectedValue(new Error("No tab with id: 42."))

    expect(await requestTabState(42, 0)).toBe(false)
  })
})

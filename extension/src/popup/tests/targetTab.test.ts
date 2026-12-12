import { afterEach, describe, expect, it, vi } from "vitest"

import { getTargetTab, parseTargetTabId } from "../targetTab"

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

import { getActiveTab } from "@shared/helpers"

/**
 * Reads the optional `tabId` query parameter of the popup URL.
 *
 * The browser action popup is always opened without it and then works on the active tab. The
 * parameter exists so that the popup can be opened as a normal tab (for example by the end-to-end
 * tests) and still be told which tab it should talk to.
 */
export function parseTargetTabId(search: string): number | undefined {
  const value = new URLSearchParams(search).get("tabId")
  if (value === null || !/^\d+$/.test(value)) return undefined

  return Number(value)
}

/** The tab the popup works on: the tab from the `tabId` query parameter or else the active tab. */
export async function getTargetTab(search = location.search): Promise<chrome.tabs.Tab | undefined> {
  const tabId = parseTargetTabId(search)
  if (tabId === undefined) return getActiveTab()

  try {
    return await chrome.tabs.get(tabId)
  } catch {
    // Unknown tab id: behave like the regular popup
    return getActiveTab()
  }
}

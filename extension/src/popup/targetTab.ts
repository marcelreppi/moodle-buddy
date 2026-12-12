import { COMMANDS } from "@shared/constants"
import { getActiveTab } from "@shared/helpers"
import { Message } from "@types"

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

async function askForState(tabId: number): Promise<boolean> {
  try {
    await chrome.tabs.sendMessage(tabId, { command: COMMANDS.GET_STATE } satisfies Message)
    return true
  } catch {
    // Nobody listens in the tab
    return false
  }
}

async function isLoading(tabId: number): Promise<boolean> {
  try {
    return (await chrome.tabs.get(tabId)).status === "loading"
  } catch {
    return false
  }
}

const RETRY_DELAY_MS = 250
// A page that is still loading is asked for about ten seconds
const MAX_TRIES = 40

/**
 * Asks the content script of a tab to send the state of its page to the popup.
 *
 * Returns false if the tab has no content script. Browsers do not run content scripts on their
 * own pages (new tab, settings, add-on store) and on pages of extensions, so nothing would ever
 * answer there. On a page that is still loading the content script is only not there yet, so
 * the question is repeated until the page is done. A page that does not finish loading within
 * the allowed tries is treated like a tab without a content script.
 */
export async function requestTabState(
  tabId: number,
  retryDelay = RETRY_DELAY_MS,
  maxTries = MAX_TRIES
): Promise<boolean> {
  const wait = () => new Promise((resolve) => setTimeout(resolve, retryDelay))

  for (let tries = 0; tries < maxTries; tries++) {
    if (await askForState(tabId)) return true

    if (!(await isLoading(tabId))) {
      // The content script starts a moment after the page has finished loading
      await wait()
      return askForState(tabId)
    }
    await wait()
  }

  return false
}

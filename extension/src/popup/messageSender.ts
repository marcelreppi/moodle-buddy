import { activeTab } from "./state"

/** Every open Moodle tab reports its scan, not only the one that the popup belongs to. */
export function isFromOtherTab(sender: chrome.runtime.MessageSender): boolean {
  return sender.tab !== undefined && sender.tab.id !== activeTab.value?.id
}

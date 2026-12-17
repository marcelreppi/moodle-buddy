import { Message } from "@types"
import { activeTab } from "../state"

export function sendToActiveTab<T extends Message>(message: T) {
  const tabId = activeTab.value?.id
  if (tabId === undefined) return

  chrome.tabs.sendMessage(tabId, message)
}

export function onMessage(listener: (message: Message) => void) {
  chrome.runtime.onMessage.addListener((message: Message) => {
    listener(message)
  })
}

import { ref } from "vue"
import { ExtensionOptions, Message, SelectionTab } from "@types"

export const activeTab = ref<chrome.tabs.Tab>()
export const options = ref<ExtensionOptions>()
export const nUpdates = ref(0)
export const backgroundScanNeedsLogin = ref(false)
export const userHasRated = ref(false)
export const totalDownloadedFiles = ref(0)
export const rateHintLevel = ref(1)
export const currentSelectionTab = ref<SelectionTab>()
export const onlyNewResources = ref(false)

export function sendToActiveTab<SentMessage extends Message>(message: SentMessage) {
  if (activeTab.value?.id) {
    chrome.tabs.sendMessage(activeTab.value.id, message)
  }
}

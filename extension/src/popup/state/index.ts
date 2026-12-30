import { ref } from "vue"
import { ExtensionOptions, SelectionTab } from "@types"

export const activeTab = ref<chrome.tabs.Tab>()
export const options = ref<ExtensionOptions>()
export const nUpdates = ref(0)
export const backgroundScanNeedsLogin = ref(false)
export const userHasRated = ref(false)
export const totalDownloadedFiles = ref(0)
export const rateHintLevel = ref(1)
export const currentSelectionTab = ref<SelectionTab>()
export const onlyNewResources = ref(false)

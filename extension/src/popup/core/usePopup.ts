import { computed, ref } from "vue"
import { ExtensionStorage, Message, StateMessage, SupportedPage } from "@types"
import { COMMANDS } from "@shared/constants"
import {
  activeTab,
  options,
  nUpdates,
  userHasRated,
  totalDownloadedFiles,
  rateHintLevel,
} from "../state"
import { getTargetTab, requestTabState } from "../targetTab"
import useRating from "../composables/useRating"
import { onMessage, sendToActiveTab } from "./messaging"

export const POPUP_VIEW = {
  LOADING: "LOADING",
  ERROR: "ERROR",
  RATING: "RATING",
  DASHBOARD: "DASHBOARD",
  COURSE: "COURSE",
  VIDEOSERVICE: "VIDEOSERVICE",
  UNSUPPORTED: "UNSUPPORTED",
} as const

export type PopupView = (typeof POPUP_VIEW)[keyof typeof POPUP_VIEW]

const VIEW_BY_PAGE: Record<SupportedPage, PopupView> = {
  dashboard: POPUP_VIEW.DASHBOARD,
  course: POPUP_VIEW.COURSE,
  activity: POPUP_VIEW.COURSE,
  videoservice: POPUP_VIEW.VIDEOSERVICE,
}

/** Finds out which page the popup was opened on and keeps the shared popup state up to date. */
export function usePopup() {
  const page = ref<SupportedPage>()
  const isLoading = ref(true)
  const hasError = ref(false)
  const { showRatingHint } = useRating()

  const view = computed<PopupView>(() => {
    if (isLoading.value) return POPUP_VIEW.LOADING
    if (hasError.value) return POPUP_VIEW.ERROR
    if (showRatingHint.value) return POPUP_VIEW.RATING
    if (page.value === undefined) return POPUP_VIEW.UNSUPPORTED
    return VIEW_BY_PAGE[page.value]
  })

  function applyState({ state }: StateMessage) {
    page.value = state.page
    options.value = state.options
    nUpdates.value = state.nUpdates
    userHasRated.value = state.userHasRated
    totalDownloadedFiles.value = state.totalDownloadedFiles
    rateHintLevel.value = state.rateHintLevel
  }

  // A tab without a content script cannot report its state. It is shown like any other page
  // that is not a Moodle page, with what the popup can read from the storage itself.
  async function showUnsupportedPage() {
    const storage = (await chrome.storage.local.get()) as ExtensionStorage
    page.value = undefined
    options.value = storage.options
    nUpdates.value = storage.nUpdates ?? 0
    isLoading.value = false
  }

  onMessage((message: Message) => {
    if (message.command === COMMANDS.STATE) {
      applyState(message as StateMessage)
    }
    if (message.command === COMMANDS.ERROR_VIEW) {
      hasError.value = true
    }
    isLoading.value = false
  })

  async function connectToTab() {
    activeTab.value = await getTargetTab()

    const tabId = activeTab.value?.id
    const hasContentScript = tabId !== undefined && (await requestTabState(tabId))
    if (!hasContentScript) {
      await showUnsupportedPage()
      return
    }

    sendToActiveTab({ command: COMMANDS.TRACK_PAGE_VIEW })
  }

  connectToTab()

  return { view, page }
}

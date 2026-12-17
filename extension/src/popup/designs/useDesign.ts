import { ref } from "vue"
import { ExtensionStorage } from "@types"
import { DEFAULT_DESIGN_ID, DesignMeta, findDesign } from "./meta"

const DESIGN_QUERY_PARAMETER = "design"
const ACCENT_QUERY_PARAMETER = "accent"
const DESIGN_ATTRIBUTE = "mbDesign"
const ACCENT_ATTRIBUTE = "mbAccent"
const MAX_HEIGHT_PROPERTY = "--mb-popup-max-height"
// Browsers do not let a popup grow taller than this
const BROWSER_POPUP_MAX_HEIGHT = 600
const SWITCHER_HEIGHT = 30

function applyDesign(design: DesignMeta, hasSwitcher: boolean) {
  const width = `${design.width}px`
  const maxHeight = hasSwitcher
    ? BROWSER_POPUP_MAX_HEIGHT - SWITCHER_HEIGHT
    : BROWSER_POPUP_MAX_HEIGHT
  document.documentElement.style.setProperty(MAX_HEIGHT_PROPERTY, `${maxHeight}px`)
  document.documentElement.dataset[DESIGN_ATTRIBUTE] = design.id
  document.documentElement.style.width = width
  document.body.style.width = width
}

function applyRequestedAccent(query: URLSearchParams) {
  const accent = query.get(ACCENT_QUERY_PARAMETER)
  if (accent !== null) {
    document.documentElement.dataset[ACCENT_ATTRIBUTE] = accent
  }
}

/**
 * The design of the popup: the `design` query parameter or else the stored choice.
 *
 * The parameter exists for the design lab, which shows several designs side by side.
 */
export function useDesign() {
  const design = ref<DesignMeta>()
  const isChosenByQuery = ref(false)

  async function loadDesign() {
    const query = new URLSearchParams(location.search)
    const requestedDesign = findDesign(query.get(DESIGN_QUERY_PARAMETER))
    isChosenByQuery.value = requestedDesign !== undefined
    applyRequestedAccent(query)

    const { popupDesign } = (await chrome.storage.local.get("popupDesign")) as ExtensionStorage
    const fallbackDesign = findDesign(DEFAULT_DESIGN_ID) as DesignMeta
    design.value = requestedDesign ?? findDesign(popupDesign) ?? fallbackDesign
    applyDesign(design.value, !isChosenByQuery.value)
  }

  async function switchDesign(designId: string) {
    await chrome.storage.local.set({ popupDesign: designId } satisfies Partial<ExtensionStorage>)
    location.reload()
  }

  loadDesign()

  return { design, isChosenByQuery, switchDesign }
}

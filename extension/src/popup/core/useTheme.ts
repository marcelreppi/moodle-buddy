import { computed, ref, watchEffect } from "vue"
import { ExtensionStorage, PopupTheme } from "@types"

export const THEME = {
  SYSTEM: "system",
  LIGHT: "light",
  DARK: "dark",
} as const satisfies Record<string, PopupTheme>

const THEME_ATTRIBUTE = "mbTheme"
const THEME_QUERY_PARAMETER = "theme"
const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)"
const NEXT_THEME: Record<PopupTheme, PopupTheme> = {
  system: THEME.LIGHT,
  light: THEME.DARK,
  dark: THEME.SYSTEM,
}
const THEME_LABELS: Record<PopupTheme, string> = {
  system: "Theme: follows your system",
  light: "Theme: light",
  dark: "Theme: dark",
}

const theme = ref<PopupTheme>(THEME.SYSTEM)
const systemPrefersDark = ref(false)

function isPopupTheme(value: unknown): value is PopupTheme {
  return Object.values(THEME).includes(value as PopupTheme)
}

const isDark = computed(() => {
  if (theme.value === THEME.SYSTEM) return systemPrefersDark.value
  return theme.value === THEME.DARK
})

async function loadTheme() {
  const requestedTheme = new URLSearchParams(location.search).get(THEME_QUERY_PARAMETER)
  if (isPopupTheme(requestedTheme)) {
    theme.value = requestedTheme
    return
  }

  const { popupTheme } = (await chrome.storage.local.get("popupTheme")) as ExtensionStorage
  if (isPopupTheme(popupTheme)) {
    theme.value = popupTheme
  }
}

let isInitialized = false

function initTheme() {
  if (isInitialized) return
  isInitialized = true

  const darkScheme = window.matchMedia(DARK_SCHEME_QUERY)
  systemPrefersDark.value = darkScheme.matches
  darkScheme.addEventListener("change", (event) => {
    systemPrefersDark.value = event.matches
  })

  watchEffect(() => {
    document.documentElement.dataset[THEME_ATTRIBUTE] = isDark.value ? THEME.DARK : THEME.LIGHT
  })

  loadTheme()
}

export function useTheme() {
  initTheme()

  const themeLabel = computed(() => THEME_LABELS[theme.value])

  function cycleTheme() {
    theme.value = NEXT_THEME[theme.value]
    chrome.storage.local.set({ popupTheme: theme.value } satisfies Partial<ExtensionStorage>)
  }

  return { theme, isDark, themeLabel, cycleTheme }
}

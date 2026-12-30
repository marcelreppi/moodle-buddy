import chromeIcon from "~/assets/images/chrome.webp"
import firefoxIcon from "~/assets/images/firefox.webp"
import { CHROME_STORE_URL, FIREFOX_STORE_URL } from "~~/constants"

export const EXTENSION_STORES = [
  {
    id: "chrome",
    browser: "Chrome",
    store: "Chrome Web Store",
    buttonLabel: "Add to Chrome",
    href: CHROME_STORE_URL,
    event: "chrome-download",
    icon: chromeIcon,
  },
  {
    id: "firefox",
    browser: "Firefox",
    store: "Firefox Add-ons",
    buttonLabel: "Add to Firefox",
    href: FIREFOX_STORE_URL,
    event: "firefox-download",
    icon: firefoxIcon,
  },
] as const

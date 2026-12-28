import { isFirefoxExtension } from "@shared/firefoxDataConsent"

function setHidden(selector: string, isHidden: boolean): void {
  document.querySelectorAll<HTMLElement>(selector).forEach((element) => {
    element.hidden = isHidden
  })
}

const isFirefox = isFirefoxExtension()
setHidden(".firefox-only", !isFirefox)
setHidden(".not-in-firefox", isFirefox)

export type Browser = "firefox" | "chrome"

/**
 * The browser the visitor uses, as far as the extension is concerned: Firefox, or Chrome for
 * everything else. Only call this on the client.
 */
export function detectBrowser(): Browser {
  return /Firefox\//.test(navigator.userAgent) ? "firefox" : "chrome"
}

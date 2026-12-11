import sanitize from "sanitize-filename"
import logger from "@shared/logger"

export function uuidv4(): string {
  return [1e7, 1e3, 4e3, 8e3, 1e11].join("-").replace(/[018]/g, (c) => {
    const n = parseFloat(c)
    return (n ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (n / 4)))).toString(16)
  })
}

export async function setIcon(tabId?: number): Promise<void> {
  if (tabId) {
    await chrome.action.setIcon({
      path: {
        16: "/icons/16.png",
        32: "/icons/32.png",
        48: "/icons/48.png",
      },
      tabId,
    })
  }
}

// Set default badge
chrome.action.setBadgeBackgroundColor({ color: "#555555" })

export async function setBadgeText(text: string, tabId?: number): Promise<void> {
  if (tabId) {
    logger.debug(`Setting local badge to: ${text}`)
    // If tabId is given reset global and only set the local one
    await chrome.action.setBadgeText({ text: "" }) // Reset global badge text
    await chrome.action.setBadgeText({ text, tabId }) // Set local badge text
  } else {
    logger.debug(`Setting global badge to: ${text}`)
    await chrome.action.setBadgeText({ text })
  }
}

export function sanitizeFileName(fileName: string, connectingString = ""): string {
  return sanitize(
    fileName.replace(/( )\1+/gi, " "), // Remove > 1 white spaces
    { replacement: connectingString }
  )
}

export function getFileTypeFromURL(url: string): string {
  const urlParts = url.split(/[#?]/)
  const urlPath = urlParts.shift()
  if (urlPath !== undefined) {
    const partParts = urlPath.split(".")
    const fileType = partParts.pop()
    if (fileType !== undefined) {
      return fileType.trim()
    }
  }

  return ""
}

export function padNumber(n: number, padding = 0): string {
  const nString = String(n)

  if (nString.length < padding) {
    return "0".repeat(padding - nString.length) + nString
  }

  return nString
}

// Raw UTF-8 bytes in a header value arrive as one character per byte
function decodeHeaderBytes(value: string): string {
  if (!/[\x80-\xff]/.test(value) || /[^\x00-\xff]/.test(value)) return value

  try {
    const bytes = Uint8Array.from(value, (c) => c.charCodeAt(0))
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch (err) {
    return value
  }
}

// Returns the file name of a Content-Disposition header or an empty string
export function parseFileNameFromContentDisposition(header: string | null | undefined): string {
  if (!header) return ""

  let fileName = ""

  // filename*=UTF-8''percent-encoded
  const extendedMatch = header.match(/filename\*\s*=\s*([\w!#$%&+^`|~-]*)'[^']*'([^;]+)/i)
  if (extendedMatch && /^utf-?8$/i.test(extendedMatch[1])) {
    try {
      fileName = decodeURIComponent(extendedMatch[2].trim())
    } catch (err) {
      fileName = ""
    }
  }

  if (fileName === "") {
    const match = header.match(/filename\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;]+))/i)
    if (match) {
      const value = match[1] !== undefined ? match[1].replace(/\\(.)/g, "$1") : match[2].trim()
      fileName = decodeHeaderBytes(value)
    }
  }

  // Only the name, never a path
  return fileName.split(/[\\/]/).pop()?.trim() ?? ""
}

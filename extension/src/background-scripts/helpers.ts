import sanitize from "sanitize-filename"
import { LOGIN_REQUIRED_BADGE_TEXT } from "@shared/badge"
import logger from "@shared/logger"
import { FOLDER_SEPARATOR_PLACEHOLDER, getUTF8Length } from "./fileNames"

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

const BADGE_COLORS = {
  DEFAULT: "#555555",
  WARNING: "#d97706",
}

chrome.action.setBadgeBackgroundColor({ color: BADGE_COLORS.DEFAULT })

export async function setBadgeText(text: string, tabId?: number): Promise<void> {
  const isWarning = text === LOGIN_REQUIRED_BADGE_TEXT
  const color = isWarning ? BADGE_COLORS.WARNING : BADGE_COLORS.DEFAULT
  await chrome.action.setBadgeBackgroundColor({ color, tabId })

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

// Longest name that sanitizeFileName returns
const MAX_FILE_NAME_BYTES = 255

/**
 * Like sanitizeFileName, for a file name that may contain {slash} placeholders for folders.
 * sanitizeFileName cuts off everything behind 255 bytes, which removes the file extension and,
 * for a file in a folder, the file name. A name that long is cleaned part by part instead.
 */
export function sanitizeLongFileName(fileName: string): string {
  if (getUTF8Length(fileName) <= MAX_FILE_NAME_BYTES) {
    return sanitizeFileName(fileName)
  }

  return fileName
    .split(FOLDER_SEPARATOR_PLACEHOLDER)
    .map((part) => {
      if (getUTF8Length(part) <= MAX_FILE_NAME_BYTES) {
        return sanitizeFileName(part)
      }

      // Clean the extension separately, so that the path can be shortened in front of it
      const dotIndex = part.lastIndexOf(".")
      const extension = dotIndex === -1 ? "" : part.slice(dotIndex + 1)
      if (extension === "" || extension.length > 16 || /\s/.test(extension)) {
        return sanitizeFileName(part)
      }
      const cleanExtension = sanitizeFileName(extension)
      const cleanName = sanitizeFileName(part.slice(0, dotIndex))
      return cleanExtension === "" ? cleanName : `${cleanName}.${cleanExtension}`
    })
    .join(FOLDER_SEPARATOR_PLACEHOLDER)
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

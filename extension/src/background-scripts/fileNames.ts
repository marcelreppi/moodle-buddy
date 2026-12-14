// File paths that the download API of the browser accepts.
//
// Both browsers reject a download when a segment of the file path is not exactly what their own
// file name sanitizer would produce, and they do not agree on the rules. Users find the files
// they already downloaded by name, so a segment that the current browser accepts is never
// changed: every step below only touches what that browser rejects.
//
// The rules are taken from the source code of the browsers, which is public:
//
// Chrome refuses a path with "Invalid filename" unless net::IsSafePortableRelativePath accepts it
// (chrome/browser/extensions/api/downloads/downloads_api.cc). Per segment that is
// net::IsSafePortablePathComponent in net/base/filename_util.cc, which uses
//   - base/i18n/file_util_icu.cc for illegal and invisible characters and for what must not be
//     at the start or end of a name (white space, dot, tilde)
//   - net/base/filename_util_internal.cc for the names reserved by Windows and for file types
//     that are integrated into the desktop (IsReservedNameOnWindows, IsShellIntegratedExtension)
//
// Firefox refuses a path with "filename must not contain illegal characters" unless every
// segment is equal to DownloadPaths.sanitize(segment)
// (toolkit/components/extensions/parent/ext-downloads.js). The rules behind it are in
// nsExternalHelperAppService::SanitizeFileName
// (uriloader/exthandler/nsExternalHelperAppService.cpp).
//
// tests/browserFileNameRules.ts is a transcription of these checks. The unit tests compare the
// functions below with it for random names, and the end-to-end test file-names.spec.ts asks a
// real Chromium whether it accepts and refuses the same names.

export interface FileNameRules {
  browser: "chrome" | "firefox"
  isWindows: boolean
}

export const UNKNOWN_FILE_NAME = "Unknown File"

// Limit of common file systems for one segment: bytes on Linux and macOS, characters on Windows
export const MAX_SEGMENT_LENGTH = 255
// An extension longer than this is not treated as one when a name is shortened
const MAX_EXTENSION_LENGTH = 16

const ILLEGAL_CHARACTERS = /[\\/:*?"<>|]/g
// Control characters, format characters (e.g. the zero-width space) and unpaired surrogates
const INVISIBLE_CHARACTERS = /[\p{Cc}\p{Cf}\p{Cs}]/gu
// Firefox accepts the Mongolian vowel separator within a name
const INVISIBLE_CHARACTERS_FIREFOX = /(?!\u180e)[\p{Cc}\p{Cf}\p{Cs}]/gu
// Code points that are no characters, which Chrome refuses
const NON_CHARACTERS = /[\ufdd0-\ufdef]|\p{Noncharacter_Code_Point}/gu
// Every space character except the plain space and the ideographic space, and line separators.
// Firefox only accepts these two spaces.
const UNUSUAL_SPACES_FIREFOX = /(?![ \u3000])[\p{Zs}\u2028\u2029]/gu

const LEADING_SPACES_AND_DOTS = /^[\s.\u180e]+/u
const TRAILING_SPACES_AND_DOTS = /[\s.\u180e]+$/u

const WINDOWS_DEVICE_NAMES = [
  ...["con", "prn", "aux", "nul", "clock$"],
  ...["1", "2", "3", "4", "5", "6", "7", "8", "9", "\u00b9", "\u00b2", "\u00b3"].flatMap((n) => [
    `com${n}`,
    `lpt${n}`,
  ]),
]
const WINDOWS_DEVICE_NAMES_FIREFOX = WINDOWS_DEVICE_NAMES.filter((name) =>
  /^[a-z0-9$]+$/.test(name)
)
const WINDOWS_SHELL_NAMES = ["desktop.ini", "thumbs.db", "conin$", "conout$"]
// Files of these types are integrated into the desktop and are refused as download names
const SHELL_EXTENSIONS = ["lnk", "local", "scf", "url"]
const SHELL_EXTENSIONS_FIREFOX = [...SHELL_EXTENSIONS, "desktop"]
const SAFE_EXTENSION_SUFFIX = ".download"

const utf8Encoder = new TextEncoder()

export function getUTF8Length(text: string): number {
  return utf8Encoder.encode(text).length
}

function getSegmentLength(segment: string, rules: FileNameRules): number {
  return rules.isWindows ? segment.length : getUTF8Length(segment)
}

function getExtension(segment: string): string {
  const dotIndex = segment.lastIndexOf(".")
  return dotIndex === -1 ? "" : segment.slice(dotIndex + 1)
}

function isReservedOnWindows(segment: string, rules: FileNameRules): boolean {
  if (rules.browser === "firefox") {
    // Firefox only checks on Windows
    const beforeFirstDot = segment.toLowerCase().split(".")[0]
    return rules.isWindows && WINDOWS_DEVICE_NAMES_FIREFOX.includes(beforeFirstDot)
  }

  // Chrome checks on every operating system
  const name = segment.toLowerCase().replace(/[ .]+$/, "")
  const beforeFirstDot = name.split(".")[0].replace(/ +$/, "")
  return (
    WINDOWS_DEVICE_NAMES.includes(name) ||
    WINDOWS_DEVICE_NAMES.includes(beforeFirstDot) ||
    WINDOWS_SHELL_NAMES.includes(name)
  )
}

// Chrome on Windows refuses names that look like a short (8.3) file name and contain a tilde
function looksLikeWindowsShortName(segment: string): boolean {
  if (segment.length > 12 || !segment.includes("~")) return false
  if (/[\s"\\/[\]:+|<>=;?,*]/u.test(segment)) return false

  const firstDot = segment.indexOf(".")
  if (firstDot === -1) return segment.length <= 8
  if (firstDot !== segment.lastIndexOf(".")) return false
  return firstDot > 0 && firstDot <= 8 && firstDot + 4 >= segment.length
}

function trimEnds(segment: string, rules: FileNameRules, isFileName: boolean): string {
  let trimmed = segment.replace(TRAILING_SPACES_AND_DOTS, "")

  const withoutLeading = trimmed.replace(LEADING_SPACES_AND_DOTS, "")
  if (withoutLeading !== trimmed) {
    // Keep the extension of a name that only consists of one, like ".pdf"
    const isOnlyExtension =
      isFileName &&
      trimmed.startsWith(".") &&
      withoutLeading !== "" &&
      !/[\s.]/u.test(withoutLeading)
    trimmed = isOnlyExtension ? `_.${withoutLeading}` : withoutLeading
  }

  if (rules.browser === "chrome") {
    // Chrome refuses a tilde at both ends
    trimmed = trimmed.replace(/^~/, "_").replace(/~$/, "_")
  }

  return trimmed
}

// Shortens a segment to the given length without cutting a character in half
function truncate(segment: string, maxLength: number, rules: FileNameRules): string {
  let result = ""
  let length = 0
  for (const character of segment) {
    length += getSegmentLength(character, rules)
    if (length > maxLength) break
    result += character
  }
  return result
}

function limitLength(
  segment: string,
  maxLength: number,
  rules: FileNameRules,
  isFileName: boolean
): string {
  if (getSegmentLength(segment, rules) <= maxLength) return segment

  let extension = isFileName ? getExtension(segment) : ""
  if (extension.length > MAX_EXTENSION_LENGTH || /\s/u.test(extension)) {
    extension = ""
  }
  const suffix = extension === "" ? "" : `.${extension}`
  const stem = segment.slice(0, segment.length - suffix.length)
  const shortStem = truncate(stem, maxLength - getSegmentLength(suffix, rules), rules)

  return trimEnds(shortStem, rules, false) + suffix
}

/**
 * Makes one segment of a file path (a folder or the file name) acceptable for the browser.
 * A segment that the browser accepts is returned unchanged.
 */
export function sanitizePathSegment(
  segment: string,
  rules: FileNameRules,
  isFileName: boolean,
  maxLength = MAX_SEGMENT_LENGTH
): string {
  const isFirefox = rules.browser === "firefox"

  let clean = segment.replace(ILLEGAL_CHARACTERS, "")
  if (isFirefox) {
    clean = clean.replace(INVISIBLE_CHARACTERS_FIREFOX, "").replace(UNUSUAL_SPACES_FIREFOX, " ")
  } else {
    clean = clean.replace(INVISIBLE_CHARACTERS, "").replace(NON_CHARACTERS, "")
  }

  clean = trimEnds(clean, rules, isFileName)

  if (isFirefox && isFileName) {
    // Firefox refuses spaces behind the last dot of a file name
    const extension = getExtension(clean)
    if (extension.includes(" ")) {
      clean = clean.slice(0, clean.length - extension.length) + extension.replace(/ /g, "_")
    }
  }

  if (!isFirefox && rules.isWindows && looksLikeWindowsShortName(clean)) {
    clean = clean.replace(/~/g, "_")
  }

  if (isReservedOnWindows(clean, rules)) {
    clean = `_${clean}`
  }

  const extension = getExtension(clean).toLowerCase()
  const isShellExtension = isFirefox
    ? SHELL_EXTENSIONS_FIREFOX.includes(extension)
    : SHELL_EXTENSIONS.includes(extension) || /^\{.*\}$/.test(extension)
  if (isShellExtension) {
    clean = clean + SAFE_EXTENSION_SUFFIX
  }

  return limitLength(clean, maxLength, rules, isFileName)
}

export const FOLDER_SEPARATOR_PLACEHOLDER = "{slash}"

function splitPath(path: string): { folders: string[]; fileName: string } {
  const segments = path.split(FOLDER_SEPARATOR_PLACEHOLDER).join("/").split("/")
  const fileName = segments.pop() ?? ""
  return { folders: segments, fileName }
}

/**
 * Makes a relative file path acceptable for the browser, segment by segment.
 * A path that the browser accepts is returned unchanged.
 */
export function sanitizeFilePath(path: string, rules: FileNameRules): string {
  const { folders, fileName } = splitPath(path)

  return [
    ...folders.map((folder) => sanitizePathSegment(folder, rules, false)).filter((f) => f !== ""),
    sanitizePathSegment(fileName, rules, true) || UNKNOWN_FILE_NAME,
  ].join("/")
}

// Length of a segment of a plain path, far below the limit of any file system
const MAX_PLAIN_SEGMENT_LENGTH = 100
const ALL_RULES: FileNameRules[] = [
  { browser: "chrome", isWindows: true },
  { browser: "firefox", isWindows: true },
]

function toPlainSegment(segment: string, isFileName: boolean): string {
  let plain = segment.replace(/\s+/gu, " ").replace(/[~%]/g, "_")

  // Apply the rules of both browsers until the segment is stable
  for (let i = 0; i < 5; i++) {
    const previous = plain
    for (const rules of ALL_RULES) {
      plain = sanitizePathSegment(plain, rules, isFileName, MAX_PLAIN_SEGMENT_LENGTH)
    }
    // Count bytes as well, a character can take up to four of them
    plain = limitLength(
      plain,
      2 * MAX_PLAIN_SEGMENT_LENGTH,
      { browser: "firefox", isWindows: false },
      isFileName
    )
    if (plain === previous) break
  }

  return plain
}

/**
 * A plain and short version of a file path that follows the rules of every browser and
 * operating system. Used as a second attempt when the browser refuses a path.
 */
export function toPlainFilePath(path: string): string {
  const { folders, fileName } = splitPath(path)

  return [
    ...folders.map((folder) => toPlainSegment(folder, false)).filter((f) => f !== ""),
    toPlainSegment(fileName, true) || UNKNOWN_FILE_NAME,
  ].join("/")
}

// The checks that the browsers apply to every segment of the file path of a download, written
// down independently of the sanitizer so that it can be tested against them.
//
// Chrome: downloads.download() rejects a path with "Invalid filename" unless every segment is a
// safe portable path component (net::IsSafePortablePathComponent in Chromium).
// Firefox: downloads.download() rejects a path with "filename must not contain illegal
// characters" unless every segment is equal to its sanitized form (SanitizeFileName in
// nsExternalHelperAppService.cpp, without collapsing whitespace and without truncating).
// Both browsers replace "%" themselves before checking.

const CHROME_DEVICES = [
  ...["con", "prn", "aux", "nul", "clock$"],
  ...["1", "2", "3", "4", "5", "6", "7", "8", "9", "\u00b9", "\u00b2", "\u00b3"].flatMap((n) => [
    `com${n}`,
    `lpt${n}`,
  ]),
]

function chromeIsReserved(name: string): boolean {
  const trimmed = name.toLowerCase().replace(/[ .]+$/, "")
  let prefix = trimmed
  const firstDot = trimmed.indexOf(".")
  if (firstDot !== -1) {
    prefix = trimmed.slice(0, firstDot).replace(/ +$/, "")
  }
  return (
    CHROME_DEVICES.some((device) => trimmed === device || prefix === device) ||
    ["desktop.ini", "thumbs.db", "conin$", "conout$"].includes(trimmed)
  )
}

function chromeCouldBeInvalidShortName(name: string): boolean {
  if (name.length > 12 || !name.includes("~")) return false
  if (/[\p{White_Space}"\\/[\]:+|<>=;?,*]/u.test(name)) return false
  const firstDot = name.indexOf(".")
  if (firstDot === -1) return name.length <= 8
  if (firstDot !== name.lastIndexOf(".")) return false
  return firstDot > 0 && firstDot <= 8 && firstDot + 4 >= name.length
}

export function chromeAccepts(segment: string, isWindows: boolean): boolean {
  const name = segment.replace(/%/g, "_")
  if (name === "") return false

  // base::i18n::IsFilenameLegal
  if (/["*/:<>?\\|\p{Cc}\p{Cf}]/u.test(name)) return false
  const codePoints = Array.from(name, (character) => character.codePointAt(0) as number)
  if (codePoints.some((c) => (c >= 0xfdd0 && c <= 0xfdef) || (c & 0xfffe) === 0xfffe)) return false
  const illegalAtEnds = /^[\p{White_Space}.~]$/u
  const characters = Array.from(name)
  if (illegalAtEnds.test(characters[0]) || illegalAtEnds.test(characters[characters.length - 1])) {
    return false
  }
  if (isWindows && chromeCouldBeInvalidShortName(name)) return false

  // IsShellIntegratedExtension
  const lastDot = name.lastIndexOf(".")
  const extension = lastDot === -1 ? "" : name.slice(lastDot + 1).toLowerCase()
  if (["local", "lnk", "scf", "url"].includes(extension)) return false
  if (extension !== "" && extension.startsWith("{") && extension.endsWith("}")) return false

  // SanitizeGeneratedFileName must not change the name
  if (/[ .\t\n\v\f\r]$/.test(name) || name.startsWith(".")) return false

  return !chromeIsReserved(name)
}

function firefoxIsReserved(name: string): boolean {
  const forbidden = [
    ...["CON", "PRN", "AUX", "NUL", "CLOCK$"],
    ...["1", "2", "3", "4", "5", "6", "7", "8", "9"].flatMap((n) => [`COM${n}`, `LPT${n}`]),
  ]
  const upper = name.toUpperCase()
  return forbidden.some(
    (f) => upper.startsWith(f) && (upper.length === f.length || upper[f.length] === ".")
  )
}

export function firefoxSanitize(name: string, isFileName: boolean, isWindows: boolean): string {
  let out = ""
  for (const character of name) {
    if ('\\/:*?"<>|%'.includes(character)) {
      out += "_"
      continue
    }
    if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(character)) continue

    if (/\p{Zs}/u.test(character) || character === "\ufeff") {
      if (out === "") continue
      out += character === "\u3000" ? character : " "
      continue
    }

    if (character === "." || character === "\u180e") {
      if (out === "") continue
    } else if (/\p{Cf}/u.test(character)) {
      out += "_"
      continue
    }

    out += character
  }

  out = out.replace(/[ \u3000.\u180e]+$/, "")

  let extension = ""
  const lastDot = out.lastIndexOf(".")
  if (lastDot !== -1) {
    extension = out.slice(lastDot)
    out = out.slice(0, lastDot)
  }
  if (isFileName) {
    extension = extension.replace(/[\b\t\r\n ]/g, "")
  }

  const needsSuffix = [".lnk", ".local", ".url", ".scf", ".desktop"].includes(
    extension.toLowerCase()
  )
  if (isWindows && firefoxIsReserved(out)) {
    out = "Untitled"
  }

  return out + extension + (needsSuffix ? ".download" : "")
}

export function firefoxAccepts(segment: string, isFileName: boolean, isWindows: boolean): boolean {
  const name = segment.replace(/%/g, "_")
  return name !== "" && name !== ".." && firefoxSanitize(name, isFileName, isWindows) === name
}

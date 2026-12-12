import { describe, expect, it } from "vitest"

import {
  FileNameRules,
  getUTF8Length,
  sanitizeFilePath,
  sanitizePathSegment,
  toPlainFilePath,
} from "../fileNames"
import { chromeAccepts, firefoxAccepts } from "./browserFileNameRules"

const CHROME: FileNameRules = { browser: "chrome", isWindows: false }
const CHROME_WINDOWS: FileNameRules = { browser: "chrome", isWindows: true }
const FIREFOX: FileNameRules = { browser: "firefox", isWindows: false }
const FIREFOX_WINDOWS: FileNameRules = { browser: "firefox", isWindows: true }
const ALL_RULES = [CHROME, CHROME_WINDOWS, FIREFOX, FIREFOX_WINDOWS]

function describeRules(rules: FileNameRules): string {
  return `${rules.browser}${rules.isWindows ? " on Windows" : ""}`
}

function getLength(segment: string, rules: FileNameRules): number {
  return rules.isWindows ? segment.length : getUTF8Length(segment)
}

// What the browser and the file system accept
function isAccepted(segment: string, rules: FileNameRules, isFileName: boolean): boolean {
  if (getLength(segment, rules) > 255) return false
  return rules.browser === "chrome"
    ? chromeAccepts(segment, rules.isWindows)
    : firefoxAccepts(segment, isFileName, rules.isWindows)
}

describe("sanitizePathSegment", () => {
  // Shapes of file names that the browsers rejected, with the name every browser gets
  const rejectedByBothBrowsers: [string, string, string][] = [
    ["zero-width space at the start", "\u200bWeek 1.pdf", "Week 1.pdf"],
    ["zero-width space inside", "Week\u200b 1.pdf", "Week 1.pdf"],
    ["zero-width joiner and non-joiner", "Wo\u200dche\u200c 2.pdf", "Woche 2.pdf"],
    ["byte order mark", "\ufeffSlides.pdf", "Slides.pdf"],
    ["soft hyphen", "Zusammen\u00adfassung.pdf", "Zusammenfassung.pdf"],
    ["direction marks", "\u200eNotes\u200f.pdf", "Notes.pdf"],
    ["word joiner", "Sheet\u2060 3.pdf", "Sheet 3.pdf"],
    ["delete character", "Sheet\u007f 4.pdf", "Sheet 4.pdf"],
    ["leading space", " Intro.pdf", "Intro.pdf"],
    ["leading spaces", "   Intro.pdf", "Intro.pdf"],
    ["leading non-breaking space", "\u00a0Intro.pdf", "Intro.pdf"],
    ["leading dot", ".hidden.txt", "hidden.txt"],
    ["leading dots", "...more.pdf", "more.pdf"],
    ["leading dot and space", ". Intro.pdf", "Intro.pdf"],
    ["only an extension", ".pdf", "_.pdf"],
    ["dot file", ".gitignore", "_.gitignore"],
    ["trailing space", "Notes ", "Notes"],
    ["trailing dot", "Notes.", "Notes"],
    ["trailing dots and spaces", "Notes . .", "Notes"],
    ["trailing non-breaking space", "Notes.pdf\u00a0", "Notes.pdf"],
    ["space left over at the start after a removed character", " Intro.pdf", "Intro.pdf"],
    ["shortcut file", "Course website.url", "Course website.url.download"],
    ["link file", "Tool.LNK", "Tool.LNK.download"],
  ]

  describe.each(ALL_RULES)("for $browser (Windows: $isWindows)", (rules) => {
    it.each(rejectedByBothBrowsers)("%s", (_title, name, expected) => {
      expect(isAccepted(name, rules, true)).toBe(false)
      expect(sanitizePathSegment(name, rules, true)).toBe(expected)
      expect(isAccepted(expected, rules, true)).toBe(true)
    })
  })

  // Names that only one browser rejects stay as they are in the other one
  const browserSpecific: [string, string, string, string][] = [
    // title, name, Chrome, Firefox
    ["tilde at the start", "~draft.pdf", "_draft.pdf", "~draft.pdf"],
    ["lock file of an office document", "~$Lecture.docx", "_$Lecture.docx", "~$Lecture.docx"],
    ["tilde at the end", "notes.txt~", "notes.txt_", "notes.txt~"],
    ["non-breaking space inside", "Cours\u00a01.pdf", "Cours\u00a01.pdf", "Cours 1.pdf"],
    [
      "narrow non-breaking space",
      "Cours 1\u202f: Intro.pdf",
      "Cours 1\u202f Intro.pdf",
      "Cours 1  Intro.pdf",
    ],
    ["thin space", "10\u2009000.csv", "10\u2009000.csv", "10 000.csv"],
    ["line separator inside", "Line\u2028break.pdf", "Line\u2028break.pdf", "Line break.pdf"],
    [
      "space behind the last dot",
      "Lecture 1. Intro to waves",
      "Lecture 1. Intro to waves",
      "Lecture 1._Intro_to_waves",
    ],
    ["desktop entry", "tool.desktop", "tool.desktop", "tool.desktop.download"],
    ["folder settings file", "desktop.ini", "_desktop.ini", "desktop.ini"],
    ["thumbnail cache", "Thumbs.db", "_Thumbs.db", "Thumbs.db"],
    ["device name with a space", "con .txt", "_con .txt", "con .txt"],
    ["class id as extension", "file.{0000-11}", "file.{0000-11}.download", "file.{0000-11}"],
  ]

  it.each(browserSpecific)("%s", (_title, name, chrome, firefox) => {
    expect(sanitizePathSegment(name, CHROME, true)).toBe(chrome)
    expect(sanitizePathSegment(name, FIREFOX, true)).toBe(firefox)
    expect(isAccepted(chrome, CHROME, true)).toBe(true)
    expect(isAccepted(firefox, FIREFOX, true)).toBe(true)
  })

  it("only applies the rules of Windows on Windows", () => {
    // Looks like a short file name of Windows, which Chrome refuses there
    expect(sanitizePathSegment("HW~1.pdf", CHROME, true)).toBe("HW~1.pdf")
    expect(sanitizePathSegment("HW~1.pdf", CHROME_WINDOWS, true)).toBe("HW_1.pdf")
    expect(sanitizePathSegment("a~b notes.pdf", CHROME_WINDOWS, true)).toBe("a~b notes.pdf")
    // Device names
    expect(sanitizePathSegment("clock$.txt", FIREFOX, true)).toBe("clock$.txt")
    expect(sanitizePathSegment("clock$.txt", FIREFOX_WINDOWS, true)).toBe("_clock$.txt")
    expect(sanitizePathSegment("clock$.txt", CHROME, true)).toBe("_clock$.txt")
  })

  it("allows spaces behind the last dot of a folder name in Firefox", () => {
    expect(sanitizePathSegment("1. Introduction", FIREFOX, false)).toBe("1. Introduction")
    expect(firefoxAccepts("1. Introduction", false, false)).toBe(true)
  })

  it("just trims the dots of a folder name", () => {
    expect(sanitizePathSegment(".git", CHROME, false)).toBe("git")
  })

  describe("length", () => {
    it("shortens a name that is too long and keeps the extension", () => {
      const name = `${"a".repeat(300)}.pdf`
      const expected = `${"a".repeat(251)}.pdf`
      expect(sanitizePathSegment(name, CHROME, true)).toBe(expected)
      expect(sanitizePathSegment(name, FIREFOX_WINDOWS, true)).toBe(expected)
    })

    it("keeps a name that just fits", () => {
      const name = `${"a".repeat(251)}.pdf`
      for (const rules of ALL_RULES) {
        expect(sanitizePathSegment(name, rules, true)).toBe(name)
      }
    })

    it("counts bytes on Linux and macOS and characters on Windows", () => {
      // 100 characters of 3 bytes each
      const name = `${"\u8b1b".repeat(100)}.pdf`
      expect(sanitizePathSegment(name, CHROME_WINDOWS, true)).toBe(name)
      expect(sanitizePathSegment(name, CHROME, true)).toBe(`${"\u8b1b".repeat(83)}.pdf`)
    })

    it("does not cut a character in half", () => {
      const name = "\u{1f4d8}".repeat(100)
      const short = sanitizePathSegment(name, CHROME, false)
      expect(short).toBe("\u{1f4d8}".repeat(63))
      expect(sanitizePathSegment(name, CHROME_WINDOWS, false)).toBe(name)
    })

    it("leaves no space or dot at the end of a shortened name", () => {
      const name = `${"a".repeat(250)} . bcdefgh.pdf`
      expect(sanitizePathSegment(name, CHROME, true)).toBe(`${"a".repeat(250)}.pdf`)
      const folder = `${"a".repeat(254)} bcd`
      expect(sanitizePathSegment(folder, CHROME, false)).toBe("a".repeat(254))
    })

    it("does not treat the end of a sentence as an extension", () => {
      const name = `${"a".repeat(240)}. This is the rest of a long sentence`
      expect(sanitizePathSegment(name, CHROME, true)).toBe(`${"a".repeat(240)}. This is the r`)
    })
  })

  // Names that the browsers accept. None of them may ever change.
  const acceptedNames = [
    "lecture.pdf",
    "Lecture 01 - Waves (v2).pdf",
    "\u00dcbung 3 L\u00f6sung.pdf",
    "R\u00e9sum\u00e9 du cours n\u00b02.pdf",
    "\u041b\u0435\u043a\u0446\u0438\u044f 1.pdf",
    "\u8b1b\u7fa9\u30ce\u30fc\u30c8 \u7b2c1\u56de.pdf",
    "\u8b1b\u7fa9\u3000\u7b2c1\u56de.pdf",
    "Notes [draft] & summary #3, part 1+2.pdf",
    "O'Brien\u2019s notes \u2014 final.pdf",
    "Notes \u{1f4d8}.pdf",
    "archive.tar.gz",
    "data_set-2026.v1.csv",
    "README",
    "100% done.pdf",
    "a~b lecture notes.pdf",
    "a  b.pdf",
    "Intro .pdf",
    "PHY_Physics_04_Oscillations_001_2026-03-03_09-05-07_lecture.pdf",
    "04_Oscillations",
    "Unknown Section",
    "$special @home (1) = {x}; ^caret `tick` !.txt",
    "_leading underscore.txt",
    "-dash.txt",
    "CONFERENCE.pdf",
    "console.log",
    "com10.txt",
    "nulls.txt",
    "x.urls",
    "file.download",
    "1.2.3",
    "a.b c.d",
  ]

  describe.each(ALL_RULES)("for $browser (Windows: $isWindows)", (rules) => {
    it.each(acceptedNames)("does not change the accepted name %j", (name) => {
      expect(isAccepted(name, rules, true)).toBe(true)
      expect(sanitizePathSegment(name, rules, true)).toBe(name)
      expect(isAccepted(name, rules, false)).toBe(true)
      expect(sanitizePathSegment(name, rules, false)).toBe(name)
    })
  })
})

// Deterministic random numbers, so that a failure can be reproduced
function createRandom(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

const FRAGMENTS = [
  ..."abcXYZ019",
  ..."   ...~~__--",
  ..."()[]{}$%&+,;=@#'!^`",
  ...'\\/:*?"<>|',
  ..."\u00e4\u00df\u00e9\u0416\u8b1b\u{1f4d8}",
  // Spaces, separators, invisible characters, control characters, non-characters
  ..."\u00a0\u202f\u2009\u3000\u1680\u2028\u2029",
  ..."\u200b\u200d\u00ad\ufeff\u180e\u200e\u2060",
  ..."\u0001\u0009\u000a\u007f\u0085\ufdd0\ufffe",
  ...["con", "aux", "nul", "com1", "lpt9", "clock$", "desktop.ini", "thumbs.db"],
  ...[".pdf", ".url", ".lnk", ".local", ".scf", ".desktop", ".tar.gz", ".{ab}"],
  ...["Lecture", "notes", " 1", "a~1", "~$"],
]

function randomName(random: () => number): string {
  const length = 1 + Math.floor(random() * 8)
  let name = ""
  for (let i = 0; i < length; i++) {
    name += FRAGMENTS[Math.floor(random() * FRAGMENTS.length)]
  }
  return name
}

describe("sanitizePathSegment compared with the checks of the browsers", () => {
  describe.each(ALL_RULES)("for $browser (Windows: $isWindows)", (rules) => {
    it.each([true, false])(
      "random names (file name: %s)",
      (isFileName) => {
        const random = createRandom(20261211)
        const failures: string[] = []
        let accepted = 0
        let repaired = 0

        for (let i = 0; i < 20000; i++) {
          const name = randomName(random)
          const clean = sanitizePathSegment(name, rules, isFileName)
          const context = `${describeRules(rules)}: ${JSON.stringify(name)} -> ${JSON.stringify(clean)}`

          if (isAccepted(name, rules, isFileName)) {
            // A name that the browser accepts is never changed
            if (clean !== name) failures.push(`changed an accepted name, ${context}`)
            accepted++
          } else if (clean !== "") {
            // Everything else is accepted afterwards
            if (!isAccepted(clean, rules, isFileName)) failures.push(`still rejected, ${context}`)
            repaired++
          }

          // Sanitizing a second time changes nothing
          if (sanitizePathSegment(clean, rules, isFileName) !== clean) {
            failures.push(`not stable, ${context}`)
          }
        }

        expect(failures.slice(0, 20)).toEqual([])
        // Make sure that both kinds of names were generated
        expect(accepted).toBeGreaterThan(1000)
        expect(repaired).toBeGreaterThan(1000)
      },
      30000
    )
  })
})

describe("sanitizeFilePath", () => {
  it("does not change an accepted path", () => {
    const path = "Moodle/Physics/04_Oscillations/PHY_Oscillations_001_lecture.pdf"
    for (const rules of ALL_RULES) {
      expect(sanitizeFilePath(path, rules)).toBe(path)
    }
  })

  it("sanitizes every segment on its own", () => {
    expect(sanitizeFilePath("Physics /\u200bWeek 1./ ~draft.pdf", CHROME)).toBe(
      "Physics/Week 1/_draft.pdf"
    )
  })

  it("replaces every folder placeholder", () => {
    expect(sanitizeFilePath("Physics/a{slash}b{slash}c.pdf", CHROME)).toBe("Physics/a/b/c.pdf")
  })

  it("drops folders without a name", () => {
    expect(sanitizeFilePath("Physics//\u200b/. ./lecture.pdf", FIREFOX)).toBe("Physics/lecture.pdf")
  })

  it("names a file without a name", () => {
    expect(sanitizeFilePath("Physics/", CHROME)).toBe("Physics/Unknown File")
    expect(sanitizeFilePath("Physics/ . ", FIREFOX)).toBe("Physics/Unknown File")
  })
})

describe("toPlainFilePath", () => {
  it("builds a short path that follows the rules of every browser", () => {
    expect(toPlainFilePath("Cours\u00a01/~$Lecture 1. Intro.docx")).toBe(
      "Cours 1/_$Lecture 1. Intro.docx"
    )
    expect(toPlainFilePath("Physics/HW~1.pdf")).toBe("Physics/HW_1.pdf")
    expect(toPlainFilePath("Physics/100% done.pdf")).toBe("Physics/100_ done.pdf")
    expect(toPlainFilePath(`Physics/${"a".repeat(300)}.pdf`)).toBe(`Physics/${"a".repeat(96)}.pdf`)
    expect(toPlainFilePath(`Physics/${"\u8b1b".repeat(100)}/a.pdf`)).toBe(
      `Physics/${"\u8b1b".repeat(66)}/a.pdf`
    )
  })

  it("is accepted by every browser for random names", () => {
    const random = createRandom(7)
    const failures: string[] = []

    for (let i = 0; i < 10000; i++) {
      const path = `${randomName(random)}{slash}${randomName(random)}`
      const plain = toPlainFilePath(path)
      const segments = plain.split("/")

      segments.forEach((segment, index) => {
        const isFileName = index === segments.length - 1
        const isAcceptedEverywhere = ALL_RULES.every((rules) =>
          isAccepted(segment, rules, isFileName)
        )
        if (segment.length > 100 || !isAcceptedEverywhere) {
          failures.push(`${JSON.stringify(path)} -> ${JSON.stringify(plain)}`)
        }
      })
    }

    expect(failures.slice(0, 20)).toEqual([])
  }, 30000)
})

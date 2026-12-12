import { sanitizePathSegment } from "../../src/background-scripts/fileNames"
import { chromeAccepts } from "../../src/background-scripts/tests/browserFileNameRules"
import { expect, test } from "../support/fixtures"
import { MOODLE_ORIGIN } from "../support/site"

/**
 * The downloader repairs file names that the browser refuses (src/background-scripts/fileNames.ts).
 * Its unit tests compare it with a transcription of the checks in the source of the browsers.
 * This test asks the real browser, so that a mistake in the transcription or a change of the
 * browser does not go unnoticed.
 */
const NAMES = [
  // Ordinary names
  "report.pdf",
  "Übung 1 – Lösung.pdf",
  "講義ノート.pdf",
  "notes (final) [v2].pdf",
  "smile 😀.pdf",
  "archive.tar.gz",
  "no extension",
  "100% done.pdf",
  "mid~dle.pdf",
  "console.pdf",
  // Spaces and dots at the ends
  " leading space.pdf",
  "trailing space.pdf ",
  "trailing dot.",
  ".hidden",
  "..two dots",
  "name.pdf.",
  // Tilde at the ends
  "~start.pdf",
  "end~",
  // Characters that cannot be seen
  "zero​width.pdf",
  "soft­hyphen.pdf",
  "byte order mark﻿.pdf",
  "tab\there.pdf",
  "line\nbreak.pdf",
  "right to left‮.pdf",
  // Unusual spaces
  "no break space.pdf",
  "thin space.pdf",
  "ideographic　space.pdf",
  // Code points that are no characters
  "non﷐character.pdf",
  "non￿character.pdf",
  // Characters that file systems refuse
  "a:b.pdf",
  "a*b.pdf",
  "a?b.pdf",
  'a"b.pdf',
  "a<b>.pdf",
  "a|b.pdf",
  // Names that Windows reserves
  "con",
  "CON.pdf",
  "nul.txt",
  "com1",
  "COM¹.txt",
  "lpt9.doc",
  "clock$",
  "desktop.ini",
  "Thumbs.db",
  // File types that are integrated into the desktop
  "shortcut.lnk",
  "settings.local",
  "command.scf",
  "website.url",
  "launcher.desktop",
  "folder.{00021401-0000-0000-C000-000000000046}",
  // Long names
  `${"a".repeat(251)}.pdf`,
  `${"a".repeat(300)}.pdf`,
  `${"ä".repeat(140)}.pdf`,
]

const RULES = { browser: "chrome", isWindows: process.platform === "win32" } as const

test.describe("file names and the browser", () => {
  test("the browser refuses exactly the names that the file name rules expect", async ({
    extension,
  }) => {
    const url = `${MOODLE_ORIGIN}/pluginfile.php/1/mod_resource/content/1/file.pdf`
    const results: string[] = []
    const refusals = new Map<string, string>()

    for (const name of NAMES) {
      const refusal = await extension.tryDownload(url, `Names/${name}`)
      if (refusal !== null) refusals.set(name, refusal)
      const expected = chromeAccepts(name, RULES.isWindows)
      if ((refusal === null) !== expected) {
        results.push(
          `${JSON.stringify(name)}: expected to be ${expected ? "accepted" : "refused"}, browser says ${refusal ?? "accepted"}`
        )
      }
    }

    expect(results).toEqual([])
    // Make sure the browser was really asked: most of the names above are refused
    expect(refusals.size).toBeGreaterThan(30)
    expect(new Set(refusals.values())).toEqual(new Set(["Invalid filename"]))
  })

  test("the browser accepts every repaired name", async ({ extension }) => {
    const url = `${MOODLE_ORIGIN}/pluginfile.php/1/mod_resource/content/1/file.pdf`
    const results: string[] = []

    for (const name of NAMES) {
      for (const isFileName of [true, false]) {
        const repaired = sanitizePathSegment(name, RULES, isFileName)
        expect(repaired, `repaired form of ${JSON.stringify(name)}`).not.toBe("")

        const path = isFileName ? `Names/${repaired}` : `Names/${repaired}/file.pdf`
        const refusal = await extension.tryDownload(url, path)
        if (refusal !== null) {
          results.push(`${JSON.stringify(name)} -> ${JSON.stringify(path)}: ${refusal}`)
        }
      }
    }

    expect(results).toEqual([])
  })
})

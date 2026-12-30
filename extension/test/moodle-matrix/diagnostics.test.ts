import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { parseHTML } from "linkedom"
import { expect, it } from "vitest"
import { getMoodleDiagnostics } from "@shared/moodleDiagnostics"
import { capturedVersions, loadManifest, loadPage } from "./seed"

function expectedGeneration(version: string) {
  if (version.startsWith("3.")) return "3.x"
  if (["4.0", "4.1", "4.2", "4.3"].includes(version)) return "4.0-4.3"
  if (version.startsWith("4.")) return "4.4-4.5"
  return "5.0+"
}

const PAGES_OUTSIDE_A_COURSE = ["dashboard", "my-courses"]
const WEEKS_COURSE_PAGE = "course-weeks"

function expectedCourseFormat(pageName: string) {
  if (PAGES_OUTSIDE_A_COURSE.includes(pageName)) return undefined
  if (pageName === WEEKS_COURSE_PAGE) return "weeks"
  return "topics"
}

for (const { id } of capturedVersions()) {
  for (const [theme, pages] of Object.entries(loadManifest(id).pages)) {
    for (const [name, page] of Object.entries(pages)) {
      if (page.status !== 200) continue
      it(`identifies ${id} ${theme} on ${name}`, () => {
        const { document } = parseHTML(loadPage(id, theme, name))
        const diagnostics = getMoodleDiagnostics(document)
        expect(diagnostics.moodleGeneration).toBe(expectedGeneration(id))
        expect(diagnostics.moodleTheme).toBe(theme)
        expect(diagnostics.courseFormat).toBe(expectedCourseFormat(name))
      })
    }
  }
}

it("only extracts plugin names from incomplete configuration and markup", () => {
  const { document } = parseHTML(`<html><head><script>
    M.cfg = {"theme":"custom_theme","sesskey":"private","userId":42};
  </script></head><body class="course-42 format-tiles"></body></html>`)
  expect(getMoodleDiagnostics(document)).toEqual({
    moodleTheme: "custom_theme",
    courseFormat: "tiles",
  })
})

it.each(['{"theme":"user@example.com"}', "{invalid}", '{"theme":{"name":"private"}}'])(
  "omits unsafe values and unknown generations for %s",
  (config) => {
    const { document } = parseHTML(`<html><head><script>M.cfg = ${config};</script></head>
      <body class="format-private@example.com"></body></html>`)
    expect(getMoodleDiagnostics(document)).toEqual({})
  }
)

const SOURCE_DIR = path.join(__dirname, "../../src")
const PAGE_READING_SOURCES = /(^|\/)(models\/|shared\/parser|content-scripts\/detector)/
const DIAGNOSTICS_REFERENCE = /moodleDiagnostics|MoodleDiagnostics|moodleGeneration/

it("keeps page detection and parsing independent of the estimates", () => {
  const pageReadingFiles = readdirSync(SOURCE_DIR, { recursive: true, encoding: "utf8" })
    .filter((file) => PAGE_READING_SOURCES.test(file) && file.endsWith(".ts"))
    .filter((file) => !file.includes("/tests/"))
  const filesUsingEstimates = pageReadingFiles.filter((file) =>
    DIAGNOSTICS_REFERENCE.test(readFileSync(path.join(SOURCE_DIR, file), "utf8"))
  )

  expect(pageReadingFiles.length).toBeGreaterThan(0)
  expect(filesUsingEstimates).toEqual([])
})

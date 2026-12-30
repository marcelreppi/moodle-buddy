import { expect, test } from "../support/fixtures"
import type { FakeMoodle } from "../support/fakeMoodle"
import type { Extension } from "../support/extension"
import { FORMULA_SHEET, STATISTICS_COURSE } from "../support/moodleFixture"

const DATASET = "/pluginfile.php/6022/mod_resource/content/1/dataset-description.xlsx"
const FORMULA_NAME = "Formula sheet"
const FOLDER = "Statistics Basics"
const ORIGINAL = new Date("2026-03-03T09:05:07").toUTCString()
const UPDATED = new Date("2026-03-04T10:06:08").toUTCString()
const FIRST_PREFIX = "2026-03-03_09-05-07_"
const UPDATED_PREFIX = "2026-03-04_10-06-08_"
const HEAD_NOT_ALLOWED = 405
const PDF_RESPONSE = { body: "Formula sheet", contentType: "application/pdf" }
const BOTH_OPTIONS = { detectFileUpdates: true, prependLastModifiedToFileName: true }

async function firstVisit(extension: Extension, moodle: FakeMoodle, options = BOTH_OPTIONS) {
  expect((await extension.storage()).courseData).toEqual({})
  await extension.setOptions(options)
  moodle.setLastModified(FORMULA_SHEET, ORIGINAL)
  moodle.setLastModified(DATASET, ORIGINAL)
  const page = await extension.openMoodlePage(STATISTICS_COURSE)
  const popup = await extension.openPopup(page)
  const { resources } = await popup.scanResult()
  const formula = resources.find((file) => file.name === FORMULA_NAME)
  expect(formula).toMatchObject({ isNew: false, isUpdated: false })
  return { page, popup, scanDate: formula?.lastModified }
}

function expectedFiles(formulaPrefix: string, datasetPrefix: string) {
  return [
    `${FOLDER}/${formulaPrefix}${FORMULA_NAME}.pdf`,
    `${FOLDER}/${datasetPrefix}Dataset description.xlsx`,
  ]
}

test.describe("Last-Modified in downloaded filenames", () => {
  for (const [label, detectFileUpdates, prependLastModifiedToFileName] of [
    ["neither option", false, false],
    ["only update detection", true, false],
    ["only the timestamp option", false, true],
  ] as const) {
    test(`first download with ${label} keeps the original filename`, async ({
      extension,
      moodle,
    }) => {
      const { popup, scanDate } = await firstVisit(extension, moodle, {
        detectFileUpdates,
        prependLastModifiedToFileName,
      })
      expect(scanDate).toBe(detectFileUpdates ? ORIGINAL : undefined)
      await popup.download()
      await extension.expectDownloads(expectedFiles("", ""))
    })
  }

  test("dates the first download and keeps both versions after an update", async ({
    extension,
    moodle,
  }) => {
    const { page, popup, scanDate } = await firstVisit(extension, moodle)
    expect(scanDate).toBe(ORIGINAL)
    await popup.download()
    const originals = expectedFiles(FIRST_PREFIX, FIRST_PREFIX)
    await extension.expectDownloads(originals)
    await popup.page.close()

    moodle.setLastModified(FORMULA_SHEET, UPDATED)
    await extension.reload(page)
    const next = await extension.openPopup(page)
    const { resources } = await next.scanResult()
    expect(resources.filter((file) => file.isUpdated).map((file) => file.name)).toEqual([
      FORMULA_NAME,
    ])
    await next.onlyNewCheckbox.check()
    await next.download()
    await extension.expectDownloads([
      ...originals,
      `${FOLDER}/${UPDATED_PREFIX}${FORMULA_NAME}.pdf`,
    ])
  })

  for (const [label, response] of [
    ["HEAD omits the date", PDF_RESPONSE],
    ["HEAD is rejected", { status: HEAD_NOT_ALLOWED }],
  ] as const) {
    test(`first download uses the file response when ${label}`, async ({ extension, moodle }) => {
      moodle.override(FORMULA_SHEET, { method: "HEAD", ...response })
      const { popup, scanDate } = await firstVisit(extension, moodle)
      expect(scanDate).toBeUndefined()
      expect(moodle.requestsTo(FORMULA_SHEET).map((request) => request.method)).toContain("HEAD")
      await popup.download()
      await extension.expectDownloads(expectedFiles(FIRST_PREFIX, FIRST_PREFIX))
    })
  }

  test("first download uses the scan date if the file response omits it", async ({
    extension,
    moodle,
  }) => {
    moodle.override(FORMULA_SHEET, { method: "GET", ...PDF_RESPONSE })
    const { popup, scanDate } = await firstVisit(extension, moodle)
    expect(scanDate).toBe(ORIGINAL)
    await popup.download()
    await extension.expectDownloads(expectedFiles(FIRST_PREFIX, FIRST_PREFIX))
  })

  test("first download leaves an undated file alone when neither response has a date", async ({
    extension,
    moodle,
  }) => {
    moodle.override(FORMULA_SHEET, PDF_RESPONSE)
    const { popup, scanDate } = await firstVisit(extension, moodle)
    expect(scanDate).toBeUndefined()
    await popup.download()
    await extension.expectDownloads(expectedFiles("", FIRST_PREFIX))
  })
})

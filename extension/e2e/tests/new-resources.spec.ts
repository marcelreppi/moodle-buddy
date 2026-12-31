import { writeFile } from "node:fs/promises"
import path from "node:path"

import { expect, test } from "../support/fixtures"
import { MOODLE_ORIGIN } from "../support/site"
import {
  DASHBOARD,
  FORMULA_SHEET,
  MARINE_BIOLOGY_COURSE,
  MARINE_BIOLOGY_COURSE_UPDATE,
  STATISTICS_COURSE,
  STATISTICS_COURSE_UPDATE,
} from "../support/moodleFixture"

const COURSE_KEY = MOODLE_ORIGIN + MARINE_BIOLOGY_COURSE
const STATISTICS_KEY = MOODLE_ORIGIN + STATISTICS_COURSE
const COURSE_FOLDER = "Marine Biology 101"
const SECTION_VIEW = MARINE_BIOLOGY_COURSE + "&section=1"
const SECTION_FIXTURE = "section-5101.html"
const COURSE_FIXTURE = "course-101.html"
const EXERCISE_SHEET_3 = "/mod/resource/view.php?id=1024"
const TIDE_TABLE = "/mod/url/view.php?id=1007"
const TIDE_TABLE_NAME = "Tide table"
const EXTERNAL_SIGN_IN_PAGE = "http://external.test/login"

test("adding a personal file to the download folder leaves course tracking intact", async ({
  extension,
  moodle,
}) => {
  await extension.setOptions({ onlyNewResources: true })
  const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  const first = await extension.openPopup(page)
  const resourceCount = await first.waitForScan()
  await first.download()
  await expect
    .poll(async () => (await extension.storage()).totalDownloadedFiles)
    .toBe(resourceCount)
  await first.page.close()

  const originalFiles = extension.downloadedFiles()
  const originalHistory = (await extension.storage()).courseData[COURSE_KEY]
  const personalFile = COURSE_FOLDER + "/My notes.txt"
  const notes = "My own lecture notes"
  await writeFile(path.join(extension.downloadsDir, personalFile), notes, { flag: "wx" })

  await extension.reload(page)
  const unchanged = await extension.openPopup(page)
  const { resources } = await unchanged.scanResult()
  expect(resources).toHaveLength(resourceCount)
  expect(resources.filter((file) => file.isNew || file.isUpdated)).toEqual([])
  expect((await extension.storage()).courseData[COURSE_KEY]).toEqual(originalHistory)
  await expect(unchanged.onlyNewCheckbox).toBeHidden()
  await unchanged.page.close()

  moodle.override(MARINE_BIOLOGY_COURSE, { file: MARINE_BIOLOGY_COURSE_UPDATE })
  await extension.reload(page)
  const updated = await extension.openPopup(page)
  const scan = await updated.scanResult()
  expect(scan.resources.filter((file) => file.isNew).map((file) => file.name)).toEqual([
    "Lecture 3 slides",
  ])
  await expect(updated.onlyNewCheckbox).toBeChecked()
  await updated.download()
  await extension.expectDownloads([
    ...originalFiles,
    personalFile,
    COURSE_FOLDER + "/Lecture 3 slides.pdf",
  ])
  expect(extension.readDownload(personalFile)).toBe(notes)
})

test("a same-name replacement stays updated until downloaded from the dashboard", async ({
  extension,
  moodle,
}) => {
  const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  const first = await extension.openPopup(page)
  await first.waitForScan()
  await first.page.close()

  const lecture = "Lecture 2 slides"
  const originalLink = "/mod/resource/view.php?id=1010"
  const replacementLink = "/mod/resource/view.php?id=1015"
  moodle.override(MARINE_BIOLOGY_COURSE, {
    body: (await page.content()).replace(originalLink, replacementLink),
  })
  await extension.reload(page)
  const replaced = await extension.openPopup(page)
  const scan = await replaced.scanResult()
  expect(scan.resources.filter((file) => file.isNew)).toEqual([])
  expect(scan.resources.filter((file) => file.isUpdated).map((file) => file.name)).toEqual([
    lecture,
  ])
  await expect(
    replaced.page.getByText(/Since last visit\s+1\s+old\s+resource\s+was\s+updated/)
  ).toBeVisible()
  await replaced.page.close()

  const dashboard = await extension.openMoodlePage(DASHBOARD)
  const popup = await extension.openPopup(dashboard)
  await popup.waitForCourses()
  const card = popup.courseCard(COURSE_FOLDER)
  await expect(card).toContainText("1 updated resource")
  await card.getByRole("button", { name: "Download updated resources" }).click()
  await extension.expectDownloads([COURSE_FOLDER + "/" + lecture + ".pdf"])
  await expect(card).toContainText("No new updates")
})

test("a single-section visit preserves the full course's seen files", async ({
  extension,
  moodle,
}) => {
  moodle.override(SECTION_VIEW, { file: SECTION_FIXTURE })
  const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  const first = await extension.openPopup(page)
  const fullCourse = await first.scanResult()
  const originalHistory = (await extension.storage()).courseData[COURSE_KEY]
  await first.page.close()

  const section = await extension.openMoodlePage(SECTION_VIEW)
  const sectionPopup = await extension.openPopup(section)
  const subset = await sectionPopup.scanResult()
  expect(subset.resources.length).toBeGreaterThan(0)
  expect(subset.resources.length).toBeLessThan(fullCourse.resources.length)
  const { courseData } = await extension.storage()
  expect(courseData[MOODLE_ORIGIN + SECTION_VIEW].seenResources).toEqual(
    subset.resources.map((file) => file.href)
  )
  expect(courseData[COURSE_KEY]).toEqual(originalHistory)
  await sectionPopup.page.close()

  await extension.reload(page)
  const back = await extension.openPopup(page)
  expect((await back.scanResult()).resources).toEqual(fullCourse.resources)
  await expect(back.onlyNewCheckbox).toBeHidden()
})

test("a file missing from one full course scan is shown as reappeared when restored", async ({
  extension,
  moodle,
}) => {
  const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  const first = await extension.openPopup(page)
  const original = await first.scanResult()
  await first.page.close()

  const lecture = "Lecture 2 slides"
  const withoutLecture = await page.evaluate((name) => {
    const copy = document.documentElement.cloneNode(true) as HTMLElement
    const module = copy.querySelector(`[data-activityname="${name}"]`)?.closest("li.activity")
    if (!module) throw new Error("Missing lecture in course fixture")
    module.remove()
    return copy.outerHTML
  }, lecture)
  moodle.override(MARINE_BIOLOGY_COURSE, { body: withoutLecture })
  await extension.reload(page)
  const missing = await extension.openPopup(page)
  const partial = await missing.scanResult()
  expect(partial.resources.map((file) => file.name)).toEqual(
    original.resources.filter((file) => file.name !== lecture).map((file) => file.name)
  )
  await missing.page.close()

  moodle.override(MARINE_BIOLOGY_COURSE, { file: COURSE_FIXTURE })
  await extension.reload(page)
  const restored = await extension.openPopup(page)
  const scan = await restored.scanResult()
  expect(scan.resources.filter((file) => file.isNew || file.isUpdated)).toEqual([])
  expect(scan.resources.filter((file) => file.isReappeared).map((file) => file.name)).toEqual([
    lecture,
  ])
  const reappearedInfo = restored.page.getByText("1 removed resource is back")
  await expect(reappearedInfo).toBeVisible()
  await expect(restored.onlyNewCheckbox).toBeHidden()

  await restored.page.getByText("Show details", { exact: true }).click()
  const reappearedDetail = restored.page.getByText("(reappeared)")
  await expect(reappearedDetail).toBeVisible()
  await restored.page.close()

  await extension.reload(page)
  const stillReappeared = await extension.openPopup(page)
  const stillReappearedInfo = stillReappeared.page.getByText("1 removed resource is back")
  await expect(stillReappearedInfo).toBeVisible()
  await stillReappeared.page.getByText("Mark as seen").click()
  await expect(stillReappearedInfo).toBeHidden()
  await stillReappeared.page.close()

  await extension.reload(page)
  const afterMarkAsSeen = await extension.openPopup(page)
  const finalScan = await afterMarkAsSeen.scanResult()
  expect(finalScan.resources.filter((file) => file.isReappeared)).toEqual([])
})

test("a file and an activity that were removed and came back are shown as reappeared", async ({
  extension,
  moodle,
}) => {
  moodle.override(MARINE_BIOLOGY_COURSE, { file: MARINE_BIOLOGY_COURSE_UPDATE })
  const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  const first = await extension.openPopup(page)
  await first.waitForScan()
  await first.page.close()

  moodle.override(MARINE_BIOLOGY_COURSE, { file: COURSE_FIXTURE })
  await extension.reload(page)
  const missing = await extension.openPopup(page)
  await missing.waitForScan()
  await missing.page.close()

  moodle.override(MARINE_BIOLOGY_COURSE, { file: MARINE_BIOLOGY_COURSE_UPDATE })
  await extension.reload(page)
  const restored = await extension.openPopup(page)
  const scan = await restored.scanResult()
  expect(scan.resources.filter((file) => file.isNew)).toEqual([])
  expect(scan.activities.filter((activity) => activity.isNew)).toEqual([])
  expect(scan.resources.filter((file) => file.isReappeared).map((file) => file.name)).toEqual([
    "Lecture 3 slides",
  ])
  await expect(restored.page.getByText("1 removed resource is back")).toBeVisible()
  const reappearedActivities = restored.page.locator("#reappeared-activities")
  await expect(reappearedActivities).toContainText("Question time")
})

test("a first visit and an unchanged second visit show nothing new", async ({ extension }) => {
  const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  const firstPopup = await extension.openPopup(page)
  await firstPopup.waitForScan()
  await expect(firstPopup.page.getByText("Since last visit")).toBeHidden()
  await firstPopup.page.close()

  await extension.reload(page)
  const popup = await extension.openPopup(page)

  expect(await popup.waitForScan()).toBe(8)
  await expect(popup.page.getByText("Since last visit")).toBeHidden()
  await expect(popup.onlyNewCheckbox).toBeHidden()
  const { resources, activities } = await popup.scanResult()
  expect([...resources, ...activities].filter((r) => r.isNew || r.isUpdated)).toEqual([])
  expect(await extension.badgeText(page)).toBe("")
})

test("a file added since the last visit is the one new resource", async ({ extension, moodle }) => {
  const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  await expect.poll(() => extension.messages("SCAN_RESULT")).toHaveLength(1)

  moodle.override(MARINE_BIOLOGY_COURSE, { file: MARINE_BIOLOGY_COURSE_UPDATE })
  await extension.reload(page)
  // One new file and one new activity, shown on the extension icon before the popup is opened
  await expect.poll(() => extension.badgeText(page)).toBe("2")

  const popup = await extension.openPopup(page)
  expect(await popup.waitForScan()).toBe(9)
  await expect(
    popup.page.getByText(/Since last visit\s+1\s+new\s+resource\s+was\s+added/)
  ).toBeVisible()
  await expect(popup.page.locator("#new-activities")).toContainText("Question time")
  const { resources, activities } = await popup.scanResult()
  expect(resources.filter((r) => r.isNew).map((r) => r.name)).toEqual(["Lecture 3 slides"])
  expect(activities.filter((a) => a.isNew).map((a) => a.name)).toEqual(["Question time"])

  // The details name the new file
  await popup.page.getByText("Show details", { exact: true }).click()
  const overlay = popup.page.locator(".shadow-custom")
  await expect(overlay).toContainText("Lecture 3 slides (new)")
  await expect(overlay).not.toContainText("Lecture 2 slides")
  await overlay.locator("svg").first().click()

  // "Download only new or updated resources" narrows the selection to that file
  await expect(popup.onlyNewCheckbox).not.toBeChecked()
  await popup.onlyNewCheckbox.check()
  await expect(popup.page.getByText("1 file(s) (PDF, etc.)")).toBeVisible()
  await expect(popup.foldersCheckbox).toBeDisabled()
  await popup.download()
  await extension.expectDownloads([`${COURSE_FOLDER}/Lecture 3 slides.pdf`])

  // The open popup stops announcing the file without a new scan of the page
  await expect(popup.downloadButton).toBeVisible()
  await expect(popup.page.getByText(/new\s+resource/)).toBeHidden()
  await expect(popup.onlyNewCheckbox).toBeHidden()

  // The downloaded file and the activity shown in the popup count as seen from now on
  await expect.poll(() => extension.badgeText(page)).toBe("")
  await extension.reload(page)
  const nextPopup = await extension.openPopup(page)
  expect(await nextPopup.waitForScan()).toBe(9)
  await expect(nextPopup.page.getByText("Since last visit")).toBeHidden()
  await expect(nextPopup.page.locator("#new-activities")).toBeHidden()
})

test("a new file whose download failed stays new, the saved files do not", async ({
  extension,
  moodle,
}) => {
  const page = await extension.openMoodlePage(STATISTICS_COURSE)
  await expect.poll(() => extension.messages("SCAN_RESULT")).toHaveLength(1)
  moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })
  moodle.override(EXERCISE_SHEET_3, { status: 404 })
  await extension.reload(page)
  const popup = await extension.openPopup(page)
  expect(await popup.waitForScan()).toBe(3)
  await expect(popup.page.getByText(/Since last visit\s+1\s+new\s+resource/)).toBeVisible()

  await popup.download()

  await extension.expectDownloads([
    "Statistics Basics/Dataset description.xlsx",
    "Statistics Basics/Formula sheet.pdf",
  ])
  await expect(popup.page.locator("summary")).toContainText("1 file couldn't be downloaded")
  await expect.poll(() => extension.badgeText(page)).toBe("1")

  await extension.reload(page)
  const nextPopup = await extension.openPopup(page)
  const { resources } = await nextPopup.scanResult()
  expect(resources.filter((r) => r.isNew).map((r) => r.name)).toEqual(["Exercise sheet 3"])
  await expect(nextPopup.page.getByText(/Since last visit\s+1\s+new\s+resource/)).toBeVisible()
  await expect(nextPopup.onlyNewCheckbox).toBeVisible()
})

test("a new file that was saved before the download was cancelled counts as seen", async ({
  extension,
  moodle,
}) => {
  const page = await extension.openMoodlePage(STATISTICS_COURSE)
  await expect.poll(() => extension.messages("SCAN_RESULT")).toHaveLength(1)
  moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })
  await extension.reload(page)
  const popup = await extension.openPopup(page)
  expect(await popup.waitForScan()).toBe(3)
  await expect(popup.page.getByText(/Since last visit\s+1\s+new\s+resource/)).toBeVisible()
  let release!: () => void
  const waitFor = new Promise<void>((resolve) => {
    release = resolve
  })
  moodle.override(FORMULA_SHEET, { waitFor, body: "late", contentType: "application/pdf" })

  await popup.downloadButton.click()
  await extension.expectDownloads([
    "Statistics Basics/Dataset description.xlsx",
    "Statistics Basics/Exercise sheet 3.pdf",
  ])
  await popup.page.getByRole("button", { name: "Cancel" }).click()
  await expect
    .poll(async () => (await extension.messages("DOWNLOAD_PROGRESS")).at(-1)?.isDone)
    .toBe(true)
  release()

  await expect
    .poll(async () => (await extension.storage()).courseData[STATISTICS_KEY].newResources)
    .toEqual([])
  await expect(popup.downloadButton).toBeVisible()
  await expect(popup.page.getByText(/new\s+resource/)).toBeHidden()
  await expect.poll(() => extension.badgeText(page)).toBe("")
  expect(extension.downloadedFiles()).not.toContain("Statistics Basics/Formula sheet.pdf")
})

test("a new link that Moodle shows as a file stays new when it leads to a web page", async ({
  extension,
  moodle,
}) => {
  const firstVisit = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  const courseWithoutTideTable = await firstVisit.evaluate((name) => {
    const copy = document.documentElement.cloneNode(true) as HTMLElement
    copy.querySelector(`[data-activityname="${name}"]`)?.closest("li.activity")?.remove()
    return copy.outerHTML
  }, TIDE_TABLE_NAME)
  await firstVisit.close()
  await extension.removeFromStorage("courseData")
  moodle.override(MARINE_BIOLOGY_COURSE, { body: courseWithoutTideTable })
  const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  await expect
    .poll(async () => (await extension.storage()).courseData?.[COURSE_KEY]?.seenResources.length)
    .toBeGreaterThan(0)
  // The link is added, and the site it leads to asks the student to sign in
  moodle.override(MARINE_BIOLOGY_COURSE, { file: COURSE_FIXTURE })
  moodle.override(TIDE_TABLE, { redirect: EXTERNAL_SIGN_IN_PAGE })
  await extension.reload(page)
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await expect(popup.page.getByText(/Since last visit\s+1\s+new\s+resource/)).toBeVisible()

  await popup.download()

  await expect(popup.page.locator("summary")).toContainText("1 file couldn't be downloaded")
  await expect(popup.page.getByText(/Since last visit\s+1\s+new\s+resource/)).toBeVisible()
  const { courseData } = await extension.storage()
  expect(courseData[COURSE_KEY].newResources).toEqual([MOODLE_ORIGIN + TIDE_TABLE])
  expect(extension.downloadedFiles()).not.toContain(`${COURSE_FOLDER}/Tide table.pdf`)
})

test("new resources stay new until they are downloaded or marked as seen", async ({
  extension,
  moodle,
}) => {
  const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  await expect.poll(() => extension.messages("SCAN_RESULT")).toHaveLength(1)
  moodle.override(MARINE_BIOLOGY_COURSE, { file: MARINE_BIOLOGY_COURSE_UPDATE })

  // Looking at the popup alone does not mark the file as seen
  await extension.reload(page)
  const firstPopup = await extension.openPopup(page)
  await expect(firstPopup.page.getByText("Since last visit")).toBeVisible()
  await firstPopup.page.close()

  await extension.reload(page)
  const popup = await extension.openPopup(page)
  await expect(popup.page.getByText("Since last visit")).toBeVisible()
  await expect.poll(() => extension.badgeText(page)).toBe("1")

  await popup.page.getByText("Mark as seen", { exact: true }).click()
  await expect(popup.page.getByText("Since last visit")).toBeHidden()
  await expect.poll(() => extension.badgeText(page)).toBe("")

  await extension.reload(page)
  const nextPopup = await extension.openPopup(page)
  expect(await nextPopup.waitForScan()).toBe(9)
  await expect(nextPopup.page.getByText("Since last visit")).toBeHidden()
  const courseData = (await extension.storage()).courseData[COURSE_KEY]
  expect(courseData.newResources).toEqual([])
  expect(courseData.seenResources).toContain(`${MOODLE_ORIGIN}/mod/resource/view.php?id=1015`)
})

test("the option to download only new resources is applied when there are new ones", async ({
  extension,
  moodle,
}) => {
  await extension.setOptions({ onlyNewResources: true })
  const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  const firstPopup = await extension.openPopup(page)
  await firstPopup.waitForScan()
  // Nothing is new on the first visit, so everything is selected
  await expect(firstPopup.page.getByText("7 file(s) (PDF, etc.)")).toBeVisible()
  await firstPopup.page.close()

  moodle.override(MARINE_BIOLOGY_COURSE, { file: MARINE_BIOLOGY_COURSE_UPDATE })
  await extension.reload(page)
  const popup = await extension.openPopup(page)
  await popup.waitForScan()

  await expect(popup.onlyNewCheckbox).toBeChecked()
  await expect(popup.page.getByText("1 file(s) (PDF, etc.)")).toBeVisible()
  await popup.download()
  await extension.expectDownloads([`${COURSE_FOLDER}/Lecture 3 slides.pdf`])
})

test.describe("update detection for known files", () => {
  test("reports a file whose modification date changed as updated", async ({
    extension,
    moodle,
  }) => {
    await extension.setOptions({ detectFileUpdates: true })
    const page = await extension.openMoodlePage(STATISTICS_COURSE)
    const firstPopup = await extension.openPopup(page)
    expect(await firstPopup.waitForScan()).toBe(2)
    await expect(firstPopup.page.getByText("Since last visit")).toBeHidden()
    await firstPopup.page.close()

    moodle.setLastModified(FORMULA_SHEET, "Tue, 01 Apr 2025 08:30:00 GMT")
    await extension.reload(page)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await expect(
      popup.page.getByText(/Since last visit\s+1\s+old\s+resource\s+was\s+updated/)
    ).toBeVisible()
    const { resources } = await popup.scanResult()
    expect(resources.filter((r) => r.isUpdated).map((r) => r.name)).toEqual(["Formula sheet"])
    expect(resources.filter((r) => r.isNew)).toEqual([])
    await expect.poll(() => extension.badgeText(page)).toBe("1")

    await popup.openDetailedSelection()
    await popup.selectAllListedResources()
    await popup.onlyNewCheckbox.check()
    expect((await popup.listedFiles()).map((file) => file.name)).toEqual(["Formula sheet"])
    expect(await popup.isResourceSelected("Formula sheet")).toBe(true)

    // Downloading the updated file settles the update
    await popup.download()
    await extension.expectDownloads(["Statistics Basics/Formula sheet.pdf"])
    await extension.reload(page)
    const nextPopup = await extension.openPopup(page)
    await nextPopup.waitForScan()
    await expect(nextPopup.page.getByText("Since last visit")).toBeHidden()
  })

  test("does not report old files as updated once the detection is switched on", async ({
    extension,
    moodle,
  }) => {
    const page = await extension.openMoodlePage(STATISTICS_COURSE)
    const firstPopup = await extension.openPopup(page)
    await firstPopup.waitForScan()
    await firstPopup.page.close()

    await extension.setOptions({ detectFileUpdates: true })
    await extension.reload(page)
    const popup = await extension.openPopup(page)
    const { resources } = await popup.scanResult()
    expect(resources.filter((file) => file.isUpdated)).toEqual([])
    await popup.page.close()

    moodle.setLastModified(FORMULA_SHEET, "Tue, 01 Apr 2025 08:30:00 GMT")
    await extension.reload(page)
    const nextPopup = await extension.openPopup(page)
    const nextScan = await nextPopup.scanResult()
    expect(nextScan.resources.filter((file) => file.isUpdated).map((file) => file.name)).toEqual([
      "Formula sheet",
    ])
  })

  test("scans a course that links to a file on another website", async ({ extension }) => {
    // With "Detect updates for previously scanned files" switched on, the content script sends
    // a HEAD request for every file. For a URL activity Moodle redirects that request to the
    // other website, where the browser blocks it (a content script may not read another
    // origin). The scan goes on without the date of that file.
    await extension.setOptions({ detectFileUpdates: true })
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)

    await expect(popup.resourceSummary).toBeVisible({ timeout: 8000 })
    expect(await popup.waitForScan()).toBe(8)
  })
})

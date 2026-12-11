import { expect, test } from "../support/fixtures"
import { MOODLE_ORIGIN } from "../support/site"

const COURSE = "/course/view.php?id=101"
// The same course with one more file ("Lecture 3 slides") and one more activity ("Question time")
const COURSE_UPDATE = "course-101.update.html"

test("a first visit and an unchanged second visit show nothing new", async ({ extension }) => {
  const page = await extension.openMoodlePage(COURSE)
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
  const page = await extension.openMoodlePage(COURSE)
  await expect.poll(() => extension.messages("SCAN_RESULT")).toHaveLength(1)

  moodle.override(COURSE, { file: COURSE_UPDATE })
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

  // "Download only new resources" narrows the selection to that file
  await expect(popup.onlyNewCheckbox).not.toBeChecked()
  await popup.onlyNewCheckbox.check()
  await expect(popup.page.getByText("1 file(s) (PDF, etc.)")).toBeVisible()
  await expect(popup.foldersCheckbox).toBeDisabled()
  await popup.download()
  await extension.expectDownloads(["Marine Biology 101/Lecture 3 slides.pdf"])

  // The downloaded file and the activity shown in the popup count as seen from now on
  await expect.poll(() => extension.badgeText(page)).toBe("")
  await extension.reload(page)
  const nextPopup = await extension.openPopup(page)
  expect(await nextPopup.waitForScan()).toBe(9)
  await expect(nextPopup.page.getByText("Since last visit")).toBeHidden()
  await expect(nextPopup.page.locator("#new-activities")).toBeHidden()
})

test("new resources stay new until they are downloaded or marked as seen", async ({
  extension,
  moodle,
}) => {
  const page = await extension.openMoodlePage(COURSE)
  await expect.poll(() => extension.messages("SCAN_RESULT")).toHaveLength(1)
  moodle.override(COURSE, { file: COURSE_UPDATE })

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
  const courseData = (await extension.storage()).courseData[`${MOODLE_ORIGIN}${COURSE}`]
  expect(courseData.newResources).toEqual([])
  expect(courseData.seenResources).toContain(`${MOODLE_ORIGIN}/mod/resource/view.php?id=1015`)
})

test("the option to download only new resources is applied when there are new ones", async ({
  extension,
  moodle,
}) => {
  await extension.setOptions({ onlyNewResources: true })
  const page = await extension.openMoodlePage(COURSE)
  const firstPopup = await extension.openPopup(page)
  await firstPopup.waitForScan()
  // Nothing is new on the first visit, so everything is selected
  await expect(firstPopup.page.getByText("7 file(s) (PDF, etc.)")).toBeVisible()
  await firstPopup.page.close()

  moodle.override(COURSE, { file: COURSE_UPDATE })
  await extension.reload(page)
  const popup = await extension.openPopup(page)
  await popup.waitForScan()

  await expect(popup.onlyNewCheckbox).toBeChecked()
  await expect(popup.page.getByText("1 file(s) (PDF, etc.)")).toBeVisible()
  await popup.download()
  await extension.expectDownloads(["Marine Biology 101/Lecture 3 slides.pdf"])
})

test.describe("update detection for known files", () => {
  const STATISTICS = "/course/view.php?id=102"

  test("reports a file whose modification date changed as updated", async ({
    extension,
    moodle,
  }) => {
    await extension.setOptions({ detectFileUpdates: true })
    const page = await extension.openMoodlePage(STATISTICS)
    const firstPopup = await extension.openPopup(page)
    expect(await firstPopup.waitForScan()).toBe(2)
    await expect(firstPopup.page.getByText("Since last visit")).toBeHidden()
    await firstPopup.page.close()

    moodle.setLastModified(
      "/pluginfile.php/6021/mod_resource/content/1/formula-sheet.pdf",
      "Tue, 01 Apr 2025 08:30:00 GMT"
    )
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

    // Downloading the updated file settles the update
    await popup.onlyNewCheckbox.check()
    await popup.download()
    await extension.expectDownloads(["Statistics Basics/Formula sheet.pdf"])
    await extension.reload(page)
    const nextPopup = await extension.openPopup(page)
    await nextPopup.waitForScan()
    await expect(nextPopup.page.getByText("Since last visit")).toBeHidden()
  })

  test("scans a course that links to a file on another website", async ({ extension }) => {
    // BUG: with "Detect updates for previously scanned files" switched on, the content script
    // sends a HEAD request for every file. For a URL activity Moodle redirects that request to
    // the other website, where the browser blocks it (a content script may not read another
    // origin). The error is not caught, so the whole scan fails. A popup that is open at that
    // moment shows "Oops... something went wrong!"; a popup opened afterwards never gets an
    // answer and shows "Scanning course..." forever.
    test.fail()

    await extension.setOptions({ detectFileUpdates: true })
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)

    await expect(popup.resourceSummary).toBeVisible({ timeout: 8000 })
    expect(await popup.waitForScan()).toBe(8)
  })
})

import { expect, test } from "../support/fixtures"
import { SECTION_NUMBERING } from "../../src/shared/sectionNumbering"
import { MOODLE_ORIGIN } from "../support/site"
import {
  MARINE_BIOLOGY_COURSE,
  MARINE_BIOLOGY_COURSE_UPDATE,
  STATISTICS_COURSE,
} from "../support/moodleFixture"

test("shows the default settings after installation", async ({ extension }) => {
  const options = await extension.openOptionsPage()

  await expect(options.locator("#autoSetMoodleURL")).toBeChecked()
  await expect(options.locator("#enableBackgroundScanning")).toBeChecked()
  await expect(options.locator("#warnAboutMissingLogin")).toBeChecked()
  await expect(options.locator("#backgroundScanInterval")).toHaveValue("30")
  await expect(options.locator("#downloadFolderAsZip")).toBeChecked()
  await expect(options.locator("#useMoodleFileName")).toBeChecked()
  await expect(options.getByLabel("Course name / File")).toBeChecked()
  await expect(options.locator("#saveToMoodleFolder")).not.toBeChecked()
  await expect(options.locator("#disableInteractionTracking")).not.toBeChecked()
  await expect(options.locator("#defaultMoodleURL")).toHaveValue("")
  await expect(options.locator("#invalid-url")).toBeHidden()
  await expect(options.locator("#save-status")).toHaveText("")
})

test("keeps changed settings and uses them for the next download", async ({ extension }) => {
  const before = (await extension.storage()).options
  const options = await extension.openOptionsPage()

  await options.locator("#saveToMoodleFolder").check()
  await expect(options.locator("#save-status")).toHaveText("Saved")
  await options.getByLabel("Course name / Section name / File").check()
  await options.locator("#maxConcurrentDownloads").fill("3")
  await expect
    .poll(async () => (await extension.storage()).options)
    .toEqual({
      ...before,
      saveToMoodleFolder: true,
      folderStructure: "CourseSectionFile",
      maxConcurrentDownloads: 3,
    })

  // The settings are still there when the page is opened again
  await options.reload()
  await expect(options.locator("#saveToMoodleFolder")).toBeChecked()
  await expect(options.getByLabel("Course name / Section name / File")).toBeChecked()
  await expect(options.getByLabel("Course name / File")).not.toBeChecked()
  await expect(options.locator("#maxConcurrentDownloads")).toHaveValue("3")
  await options.close()

  const page = await extension.openMoodlePage(STATISTICS_COURSE)
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await popup.download()
  await extension.expectDownloads([
    "Moodle/Statistics Basics/Descriptive statistics/Dataset description.xlsx",
    "Moodle/Statistics Basics/Descriptive statistics/Formula sheet.pdf",
  ])
})

test("still downloads after the field for the maximum of downloads was emptied", async ({
  extension,
}) => {
  const options = await extension.openOptionsPage()
  await options.locator("#maxConcurrentDownloads").fill("3")
  await expect(options.locator("#save-status")).toHaveText("Saved")
  await expect(options.locator("#save-status")).toHaveText("", { timeout: 5000 })
  await options.locator("#maxConcurrentDownloads").fill("0")
  await expect(options.locator("#save-status")).toHaveText("")
  await options.locator("#maxConcurrentDownloads").fill("")
  await expect(options.locator("#save-status")).toHaveText("")
  await options.locator("#saveToMoodleFolder").check()
  await expect
    .poll(async () => (await extension.storage()).options)
    .toMatchObject({ saveToMoodleFolder: true, maxConcurrentDownloads: 3 })
  await expect(options.locator("#maxConcurrentDownloads")).toHaveValue("3")
  await options.close()

  const page = await extension.openMoodlePage(STATISTICS_COURSE)
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await popup.download()
  await extension.expectDownloads([
    "Moodle/Statistics Basics/Dataset description.xlsx",
    "Moodle/Statistics Basics/Formula sheet.pdf",
  ])
})

test("replaces a stored number with which no download would start", async ({ extension }) => {
  await extension.setOptions({ maxConcurrentDownloads: 0 })
  const options = await extension.openOptionsPage()
  await options.locator("#saveToMoodleFolder").check()

  await expect
    .poll(async () => (await extension.storage()).options)
    .toMatchObject({ saveToMoodleFolder: true, maxConcurrentDownloads: 100 })
})

test("keeps the old section numbering only as long as section numbers are in use", async ({
  extension,
}) => {
  expect((await extension.storage()).sectionNumbering).toBe(SECTION_NUMBERING.MOODLE)

  // A user of version 1.59 with section numbers in the folder names, after the update
  await extension.setOptions({ prependSectionIndexToFolderName: true })
  await extension.setStorage({ sectionNumbering: SECTION_NUMBERING.COURSE })

  const options = await extension.openOptionsPage()
  await options.locator("#saveToMoodleFolder").check()
  await expect.poll(async () => (await extension.storage()).options.saveToMoodleFolder).toBe(true)
  expect((await extension.storage()).sectionNumbering).toBe(SECTION_NUMBERING.COURSE)

  await options.locator("#prependSectionIndexToFolderName").uncheck()
  await expect
    .poll(async () => (await extension.storage()).sectionNumbering)
    .toBe(SECTION_NUMBERING.MOODLE)

  await options.locator("#prependSectionIndexToFolderName").check()
  await expect
    .poll(async () => (await extension.storage()).options.prependSectionIndexToFolderName)
    .toBe(true)
  expect((await extension.storage()).sectionNumbering).toBe(SECTION_NUMBERING.MOODLE)
})

test("warns about a Moodle address that is not a URL", async ({ extension }) => {
  const options = await extension.openOptionsPage()

  await options.locator("#defaultMoodleURL").fill("not a url")
  await expect(options.locator("#invalid-url")).toBeVisible()

  await options.locator("#defaultMoodleURL").fill("https://moodle.example.edu/my")
  await expect(options.locator("#invalid-url")).toBeHidden()
  await expect
    .poll(async () => (await extension.storage()).options.defaultMoodleURL)
    .toBe("https://moodle.example.edu/my")
})

test("clears the remembered courses on request", async ({ extension, moodle }) => {
  const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  await expect.poll(() => extension.messages("SCAN_RESULT")).toHaveLength(1)
  expect(Object.keys((await extension.storage()).courseData)).toEqual([
    `${MOODLE_ORIGIN}${MARINE_BIOLOGY_COURSE}`,
  ])

  const options = await extension.openOptionsPage()
  await options.getByRole("button", { name: "Clear stored course data" }).click()
  await expect(options.locator("#clear-button")).toBeDisabled()
  await expect(options.locator("#clear-button")).toHaveText("Cleared")
  await expect(options.locator("#save-status")).toHaveText("Course data cleared")
  await expect.poll(async () => (await extension.storage()).courseData).toEqual({})
  await options.close()

  // Without remembered data the changed course is a first visit again: nothing is new
  moodle.override(MARINE_BIOLOGY_COURSE, { file: MARINE_BIOLOGY_COURSE_UPDATE })
  await extension.reload(page)
  const popup = await extension.openPopup(page)
  expect(await popup.waitForScan()).toBe(9)
  await expect(popup.page.getByText("Since last visit")).toBeHidden()
})

test("opens the options page from the popup", async ({ extension }) => {
  const page = await extension.openMoodlePage("/course/view.php?id=103")
  const popup = await extension.openPopup(page)
  await popup.waitForScan()

  const [options] = await Promise.all([
    extension.context.waitForEvent("page"),
    popup.page.getByText("Options", { exact: true }).click(),
  ])

  await expect(options).toHaveURL(extension.url("pages/options/options.html"))
  await expect(options.getByText("Your personal Moodle URL")).toBeVisible()
})

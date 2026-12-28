import type { Page } from "@playwright/test"

import type { Extension } from "../../support/extension"
import { EXTERNAL_ORIGIN } from "../../support/fakeMoodle"
import { expect, test, versionNumber, type RealMoodle, type Student } from "../support/realMoodle"

const LOGIN_REQUIRED_BADGE = "!"
const NO_BADGE = ""
const KNOWN_UPDATES = 2
const MISSING_COURSE_ID = 999_999
const TIME_FOR_A_COURSE_REQUEST_MS = 2000
const COURSE_SCAN_RESULT = "BG_COURSE_SCAN_RESULT"

function courseLinksOf(realMoodle: RealMoodle): string[] {
  return Object.values(realMoodle.manifest.courses)
    .map((course) => `${realMoodle.origin}/course/view.php?id=${course.id}`)
    .sort()
}

async function rememberCourses(
  student: Student,
  extension: Extension,
  realMoodle: RealMoodle
): Promise<void> {
  const coursesPage = versionNumber(realMoodle.version) >= 400 ? "/my/courses.php" : "/my/"
  const page = await student.open(coursesPage)
  const popup = await extension.openPopup(page)
  await popup.waitForCourses()
  await expect
    .poll(async () => [...(await extension.storage()).overviewCourseLinks].sort())
    .toEqual(courseLinksOf(realMoodle))
  await popup.page.close()
  await page.close()
}

async function openWebsite(extension: Extension): Promise<Page> {
  const website = await extension.context.newPage()
  await website.goto(EXTERNAL_ORIGIN)
  await extension.waitForContentScript(website)
  return website
}

async function makeScanDue(extension: Extension): Promise<void> {
  await extension.setStorage({ lastBackgroundScanMillis: 0 })
}

async function waitForScan(extension: Extension, website: Page): Promise<void> {
  await expect
    .poll(async () => (await extension.storage()).lastBackgroundScanMillis)
    .toBeGreaterThan(0)
  await website.waitForTimeout(TIME_FOR_A_COURSE_REQUEST_MS)
}

async function scannedCourses(extension: Extension): Promise<string[]> {
  const results = await extension.messages(COURSE_SCAN_RESULT)
  return results.map((result) => result.href).sort()
}

test.beforeEach(async ({ student, extension, realMoodle }) => {
  await rememberCourses(student, extension, realMoodle)
})

test("reads every course of a logged in student and announces a new file", async ({
  extension,
  realMoodle,
}) => {
  const { courseData } = await extension.storage()
  const courseWithFiles = Object.values(courseData).find((data) => data.seenResources.length > 0)
  if (!courseWithFiles) throw new Error("No seeded course has files")
  courseWithFiles.seenResources.pop()
  await extension.setStorage({ courseData })

  await makeScanDue(extension)
  await openWebsite(extension)

  await expect.poll(() => extension.badgeText()).toBe("1")
  expect(await scannedCourses(extension)).toEqual(courseLinksOf(realMoodle))
  expect((await extension.storage()).backgroundScanNeedsLogin).toBe(false)
})

test("skips a deleted course without asking for a login", async ({ extension, realMoodle }) => {
  const deletedCourse = `${realMoodle.origin}/course/view.php?id=${MISSING_COURSE_ID}`
  await extension.setStorage({
    overviewCourseLinks: [deletedCourse, ...courseLinksOf(realMoodle)],
  })

  await makeScanDue(extension)
  const website = await openWebsite(extension)
  await waitForScan(extension, website)

  await expect.poll(() => scannedCourses(extension)).toEqual(courseLinksOf(realMoodle))
  expect((await extension.storage()).backgroundScanNeedsLogin).toBe(false)
  expect(await extension.badgeText()).toBe(NO_BADGE)
})

test("asks for a login after the session has ended until the student is back", async ({
  student,
  extension,
  realMoodle,
}) => {
  await extension.setStorage({ nUpdates: KNOWN_UPDATES })
  await student.loseSession()
  await makeScanDue(extension)
  const website = await openWebsite(extension)

  await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)
  expect((await extension.storage()).nUpdates).toBe(KNOWN_UPDATES)
  const popup = await extension.openPopup(website)
  await expect(popup.backgroundScanLoginHint).toBeVisible()
  await popup.page.close()

  await student.logIn()
  await student.openCourse("topics")

  await expect.poll(async () => (await extension.storage()).backgroundScanNeedsLogin).toBe(false)
  expect(await scannedCourses(extension)).toEqual(courseLinksOf(realMoodle))
  await website.reload()
  await extension.waitForContentScript(website)
  await expect.poll(() => extension.badgeText()).toBe(NO_BADGE)
  const popupAfterLogin = await extension.openPopup(website)
  await expect(popupAfterLogin.unsupportedView).toBeVisible()
  await expect(popupAfterLogin.backgroundScanLoginHint).toBeHidden()
})

test("hides the warning when the student switches it off", async ({ student, extension }) => {
  await student.loseSession()
  await makeScanDue(extension)
  await openWebsite(extension)
  await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)

  await extension.setOptions({ warnAboutMissingLogin: false })
  await expect.poll(() => extension.badgeText()).toBe(NO_BADGE)

  await makeScanDue(extension)
  const website = await openWebsite(extension)
  await waitForScan(extension, website)
  expect((await extension.storage()).backgroundScanNeedsLogin).toBe(false)
  expect(await extension.badgeText()).toBe(NO_BADGE)
})

test("neither scans nor warns when background scanning is switched off", async ({
  student,
  extension,
}) => {
  await student.loseSession()
  await extension.setOptions({ enableBackgroundScanning: false })
  await makeScanDue(extension)
  const website = await openWebsite(extension)
  const popup = await extension.openPopup(website)
  await expect(popup.unsupportedView).toBeVisible()

  const storage = await extension.storage()
  expect(storage.lastBackgroundScanMillis).toBe(0)
  expect(storage.backgroundScanNeedsLogin).toBe(false)
  expect(await extension.badgeText()).toBe(NO_BADGE)
  await expect(popup.backgroundScanLoginHint).toBeHidden()
})

import type { Extension } from "../support/extension"
import { EXTERNAL_ORIGIN } from "../support/fakeMoodle"
import { expect, test } from "../support/fixtures"
import { MOODLE_ORIGIN } from "../support/site"

const COURSE_PATH = "/course/view.php"
const UNSUPPORTED_MOODLE_PAGE = "/user/profile.php?id=7"
const LOGIN_REQUIRED_BADGE = "!"
const WARNING_BADGE_COLOR = [217, 119, 6, 255]
const DEFAULT_BADGE_COLOR = [85, 85, 85, 255]

/** The dashboard tells the extension which courses to watch */
async function watchDashboardCourses(extension: Extension): Promise<void> {
  const dashboard = await extension.openMoodlePage("/my/")
  const dashboardPopup = await extension.openPopup(dashboard)
  await dashboardPopup.waitForCourses()
  await dashboardPopup.page.close()
  await dashboard.close()
}

test("announces updates found by the background scan on any page", async ({
  extension,
  moodle,
}) => {
  await watchDashboardCourses(extension)

  // A file is added to one course and the next background scan is due
  moodle.override("/course/view.php?id=102", { file: "course-102.update.html" })
  await extension.setStorage({ lastBackgroundScanMillis: 0 })

  // Loading any page triggers the scan: the service worker fetches the courses and has them
  // parsed by the content script of the active tab
  const page = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await page.bringToFront()

  await expect.poll(async () => (await extension.storage()).nUpdates, { timeout: 20_000 }).toBe(1)
  await expect.poll(() => extension.badgeText()).toBe("1")
  expect((await extension.storage()).lastBackgroundScanMillis).toBeGreaterThan(0)

  const popup = await extension.openPopup(page)
  await expect(popup.unsupportedView).toBeVisible()
  await expect(popup.page.getByText(/There is\s+1\s+update\s+to your courses/)).toBeVisible()
})

test("does not scan in the background when the option is switched off", async ({
  extension,
  moodle,
}) => {
  await watchDashboardCourses(extension)
  const courseRequests = moodle.requestsTo("/course/view.php").length

  await extension.setOptions({ enableBackgroundScanning: false })
  await extension.setStorage({ lastBackgroundScanMillis: 0 })
  const page = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await page.bringToFront()
  await page.waitForTimeout(1500)

  expect(moodle.requestsTo("/course/view.php")).toHaveLength(courseRequests)
  expect((await extension.storage()).lastBackgroundScanMillis).toBe(0)
})

test.describe("expired Moodle session", () => {
  const UPDATES_BEFORE_LOGOUT = 2

  test.beforeEach(async ({ extension, moodle }) => {
    await watchDashboardCourses(extension)
    await extension.setStorage({ nUpdates: UPDATES_BEFORE_LOGOUT, lastBackgroundScanMillis: 0 })
    moodle.loggedOut = true
  })

  test("warns on the icon and in the popup and keeps the known updates", async ({
    extension,
    moodle,
  }) => {
    const courseRequests = moodle.requestsTo(COURSE_PATH).length

    const page = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
    expect(page.url()).toBe(`${MOODLE_ORIGIN}/login/index.php`)
    await page.bringToFront()

    await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)
    expect(await extension.badgeColor()).toEqual(WARNING_BADGE_COLOR)
    const storage = await extension.storage()
    expect(storage.backgroundScanNeedsLogin).toBe(true)
    expect(storage.nUpdates).toBe(UPDATES_BEFORE_LOGOUT)
    // The scan stops at the first course that asks for a login
    expect(moodle.requestsTo(COURSE_PATH)).toHaveLength(courseRequests + 1)

    const popup = await extension.openPopup(page)
    await expect(popup.unsupportedView).toBeVisible()
    await expect(popup.backgroundScanLoginHint).toBeVisible()
    await expect(popup.page.getByText(/There are\s+2\s+updates\s+to your courses/)).toBeVisible()
    await popup.page.close()

    // The warning stays on other websites and no further scan is started before the next is due
    const otherWebsite = await extension.context.newPage()
    await otherWebsite.goto(EXTERNAL_ORIGIN)
    await extension.waitForContentScript(otherWebsite)
    await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)
    expect(moodle.requestsTo(COURSE_PATH)).toHaveLength(courseRequests + 1)
  })

  test("removes the warning once the courses can be scanned again", async ({
    extension,
    moodle,
  }) => {
    const loginPage = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
    await loginPage.bringToFront()
    await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)
    await loginPage.close()

    // The student logs in and opens a course. Meanwhile a file was added to another course.
    moodle.loggedOut = false
    moodle.override(`${COURSE_PATH}?id=102`, { file: "course-102.update.html" })
    const course = await extension.openMoodlePage(`${COURSE_PATH}?id=101`)
    await course.bringToFront()

    await expect
      .poll(async () => (await extension.storage()).backgroundScanNeedsLogin, { timeout: 20_000 })
      .toBe(false)
    expect((await extension.storage()).nUpdates).toBe(1)

    const page = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
    await page.bringToFront()
    await expect.poll(() => extension.badgeText()).toBe("1")
    expect(await extension.badgeColor()).toEqual(DEFAULT_BADGE_COLOR)
    const popup = await extension.openPopup(page)
    await expect(popup.unsupportedView).toBeVisible()
    await expect(popup.backgroundScanLoginHint).toBeHidden()
  })

  test("removes the warning when background scanning is switched off", async ({ extension }) => {
    const loginPage = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
    await loginPage.bringToFront()
    await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)

    await extension.setOptions({ enableBackgroundScanning: false })

    await expect.poll(() => extension.badgeText()).toBe(UPDATES_BEFORE_LOGOUT.toString())
    expect(await extension.badgeColor()).toEqual(DEFAULT_BADGE_COLOR)
    expect((await extension.storage()).backgroundScanNeedsLogin).toBe(false)

    const otherWebsite = await extension.context.newPage()
    await otherWebsite.goto(EXTERNAL_ORIGIN)
    await extension.waitForContentScript(otherWebsite)
    await otherWebsite.bringToFront()
    await expect.poll(() => extension.badgeText()).toBe(UPDATES_BEFORE_LOGOUT.toString())
    const popup = await extension.openPopup(otherWebsite)
    await expect(popup.unsupportedView).toBeVisible()
    await expect(popup.backgroundScanLoginHint).toBeHidden()
  })

  test("does not warn when background scanning is switched off", async ({ extension, moodle }) => {
    const courseRequests = moodle.requestsTo(COURSE_PATH).length
    await extension.setOptions({ enableBackgroundScanning: false })

    const loginPage = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
    await loginPage.bringToFront()
    await loginPage.waitForTimeout(1500)

    expect(moodle.requestsTo(COURSE_PATH)).toHaveLength(courseRequests)
    expect(await extension.badgeText()).toBe(UPDATES_BEFORE_LOGOUT.toString())
    expect(await extension.badgeColor()).toEqual(DEFAULT_BADGE_COLOR)
    expect((await extension.storage()).backgroundScanNeedsLogin).toBeFalsy()
    const popup = await extension.openPopup(loginPage)
    await expect(popup.unsupportedView).toBeVisible()
    await expect(popup.backgroundScanLoginHint).toBeHidden()
  })
})

test("skips a course that leads to another page than the login page", async ({
  extension,
  moodle,
}) => {
  await watchDashboardCourses(extension)
  // One course asks to enrol again and names the login page only as a parameter
  moodle.override(`${COURSE_PATH}?id=101`, {
    redirect: `${MOODLE_ORIGIN}/enrol/index.php?id=101&next=/login/index.php`,
  })
  moodle.override(`${COURSE_PATH}?id=102`, { file: "course-102.update.html" })
  await extension.setStorage({ lastBackgroundScanMillis: 0 })

  const page = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await page.bringToFront()

  await expect.poll(() => extension.badgeText(), { timeout: 20_000 }).toBe("1")
  expect(await extension.badgeColor()).toEqual(DEFAULT_BADGE_COLOR)
  expect((await extension.storage()).backgroundScanNeedsLogin).toBe(false)
})

test("does not ask for a login when Moodle cannot be reached", async ({ extension, moodle }) => {
  await watchDashboardCourses(extension)
  const courseRequests = moodle.requestsTo(COURSE_PATH).length
  moodle.override(COURSE_PATH, { networkError: true })
  await extension.setStorage({ lastBackgroundScanMillis: 0 })

  const page = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await page.bringToFront()
  await expect.poll(() => moodle.requestsTo(COURSE_PATH).length).toBeGreaterThan(courseRequests)
  await page.waitForTimeout(1500)

  expect((await extension.storage()).backgroundScanNeedsLogin).toBeFalsy()
  expect(await extension.badgeText()).toBe("")
  const popup = await extension.openPopup(page)
  await expect(popup.unsupportedView).toBeVisible()
  await expect(popup.backgroundScanLoginHint).toBeHidden()
})

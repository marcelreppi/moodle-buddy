import type { Page } from "@playwright/test"

import type { Extension } from "../support/extension"
import { EXTERNAL_ORIGIN } from "../support/fakeMoodle"
import { expect, test } from "../support/fixtures"
import { MOODLE_ORIGIN } from "../support/site"
import {
  DASHBOARD,
  MARINE_BIOLOGY_COURSE,
  MARINE_BIOLOGY_COURSE_UPDATE,
  STATISTICS_COURSE,
  STATISTICS_COURSE_UPDATE,
} from "../support/moodleFixture"

const SCAN_TIMEOUT_MS = 20_000
const TIME_FOR_A_REQUEST_MS = 1500
const COURSE_PATH = "/course/view.php"
const UNSUPPORTED_MOODLE_PAGE = "/user/profile.php?id=7"
const CHANGE_PASSWORD_PATH = "/login/change_password.php"
const BROWSER_PAGE = "chrome://version"
const LOGIN_REQUIRED_BADGE = "!"
const LOGIN_PATH = "/login/index.php"
const WARNING_BADGE_COLOR = [253, 230, 138, 255]
const DEFAULT_BADGE_COLOR = [85, 85, 85, 255]
const SUPPORTED_ACTIVITY_PAGE = "/mod/assign/view.php?id=1006"
const ENROLMENT_PATH = "/enrol/index.php"
const DELETED_COURSE = `${COURSE_PATH}?id=999999`

async function openWebsite(extension: Extension): Promise<Page> {
  const website = await extension.context.newPage()
  await website.goto(EXTERNAL_ORIGIN)
  await extension.waitForContentScript(website)
  return website
}

/** Until it is closed, the page can receive messages but not handle them. */
async function keepBusy(page: Page): Promise<void> {
  await page.evaluate(() => {
    setTimeout(() => {
      const end = Date.now() + 60_000
      while (Date.now() < end);
    })
  })
}

test("announces updates found by the background scan on any page", async ({
  extension,
  moodle,
}) => {
  await extension.watchDashboardCourses()

  // A file is added to one course and the next background scan is due
  moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })
  await extension.setStorage({ lastBackgroundScanMillis: 0 })

  // Loading any page triggers the scan: the service worker fetches the courses and has them
  // parsed by the content script of the active tab
  const page = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await page.bringToFront()

  await expect
    .poll(async () => (await extension.storage()).nUpdates, { timeout: SCAN_TIMEOUT_MS })
    .toBe(1)
  await expect.poll(() => extension.badgeText()).toBe("1")
  expect((await extension.storage()).lastBackgroundScanMillis).toBeGreaterThan(0)

  const popup = await extension.openPopup(page)
  await expect(popup.unsupportedView).toBeVisible()
  await expect(popup.page.getByText(/There is\s+1\s+update\s+to your courses/)).toBeVisible()
})

test("scans on request while a browser page without content scripts is active", async ({
  extension,
  moodle,
}) => {
  await extension.watchDashboardCourses()
  const website = await extension.context.newPage()
  await website.goto(EXTERNAL_ORIGIN)
  await extension.waitForContentScript(website)
  moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })

  const browserPage = await extension.context.newPage()
  await browserPage.goto(BROWSER_PAGE)
  await browserPage.bringToFront()
  await extension.triggerBackgroundScan()

  await expect.poll(() => extension.badgeText(), { timeout: SCAN_TIMEOUT_MS }).toBe("1")
  expect((await extension.storage()).nUpdates).toBe(1)
})

test("shows the result of a background scan in a popup that is already open", async ({
  extension,
  moodle,
}) => {
  await extension.watchDashboardCourses()
  const website = await extension.context.newPage()
  await website.goto(EXTERNAL_ORIGIN)
  await extension.waitForContentScript(website)
  const popup = await extension.openPopup(website)
  await expect(popup.unsupportedView).toBeVisible()
  const updateCount = popup.page.getByText(/There is\s+1\s+update\s+to your courses/)
  await expect(updateCount).toBeHidden()

  moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })
  await extension.triggerBackgroundScan()
  await expect(updateCount).toBeVisible({ timeout: SCAN_TIMEOUT_MS })

  moodle.loggedOut = true
  moodle.override(STATISTICS_COURSE, { redirect: `${MOODLE_ORIGIN}/login/index.php` })
  await extension.triggerBackgroundScan()
  await expect(popup.backgroundScanLoginHint).toBeVisible({ timeout: SCAN_TIMEOUT_MS })
  await expect(updateCount).toBeVisible()
})

test("reads the courses in another tab when the first one is closed meanwhile", async ({
  extension,
  moodle,
}) => {
  await extension.watchDashboardCourses()
  moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })
  await openWebsite(extension)
  const busyWebsite = await openWebsite(extension)
  await busyWebsite.bringToFront()

  // The tab gets the courses but is closed before it can read them
  const courseRequests = moodle.requestsTo(COURSE_PATH).length
  const { overviewCourseLinks } = await extension.storage()
  await keepBusy(busyWebsite)
  await extension.triggerBackgroundScan()
  await expect
    .poll(() => moodle.requestsTo(COURSE_PATH).length)
    .toBe(courseRequests + overviewCourseLinks.length)
  expect(await extension.badgeText()).toBe("")
  await busyWebsite.close()

  await expect.poll(() => extension.badgeText(), { timeout: SCAN_TIMEOUT_MS }).toBe("1")
})

test("does not read a course in another tab after the scan has ended", async ({
  extension,
  moodle,
}) => {
  await extension.watchDashboardCourses()
  moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })
  moodle.override(`${COURSE_PATH}?id=103`, { redirect: `${MOODLE_ORIGIN}${LOGIN_PATH}` })
  const website = await openWebsite(extension)
  const busyWebsite = await openWebsite(extension)
  await busyWebsite.bringToFront()
  const { courseData } = await extension.storage()

  await keepBusy(busyWebsite)
  await extension.triggerBackgroundScan()
  await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)
  await busyWebsite.close()
  await website.waitForTimeout(TIME_FOR_A_REQUEST_MS)

  expect((await extension.storage()).courseData).toEqual(courseData)
})

test("stops requesting courses when scanning is disabled mid-scan", async ({
  extension,
  moodle,
}) => {
  await extension.watchDashboardCourses()
  const courseRequests = moodle.requestsTo(COURSE_PATH).length
  let releaseCourse!: () => void
  const waitFor = new Promise<void>((resolve) => {
    releaseCourse = resolve
  })
  moodle.override(COURSE_PATH, { waitFor, status: 403 })
  await extension.setStorage({ lastBackgroundScanMillis: 0 })
  const page = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await expect.poll(() => moodle.requestsTo(COURSE_PATH).length).toBeGreaterThan(courseRequests)
  await extension.setOptions({ enableBackgroundScanning: false })
  releaseCourse()
  await page.waitForTimeout(TIME_FOR_A_REQUEST_MS)
  expect(moodle.requestsTo(COURSE_PATH)).toHaveLength(courseRequests + 1)
  expect(await extension.badgeText()).toBe("")
})

test("does not start over on the next page when the browser ends a scan", async ({
  extension,
  moodle,
}) => {
  await extension.watchDashboardCourses()
  const courseRequests = moodle.requestsTo(COURSE_PATH).length
  const neverAnswers = new Promise<void>(() => {})
  moodle.override(COURSE_PATH, { waitFor: neverAnswers })
  await extension.setStorage({ lastBackgroundScanMillis: 0 })
  await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await expect.poll(() => moodle.requestsTo(COURSE_PATH).length).toBe(courseRequests + 1)

  await extension.stopServiceWorker()
  const nextPage = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await nextPage.waitForTimeout(TIME_FOR_A_REQUEST_MS)

  expect(moodle.requestsTo(COURSE_PATH)).toHaveLength(courseRequests + 1)
})

test.describe("expired Moodle session", () => {
  const UPDATES_BEFORE_LOGOUT = 2

  test.beforeEach(async ({ extension, moodle }) => {
    await extension.watchDashboardCourses()
    await extension.setStorage({ nUpdates: UPDATES_BEFORE_LOGOUT, lastBackgroundScanMillis: 0 })
    moodle.loggedOut = true
  })

  test("warns on the icon and in the popup and keeps the known updates", async ({
    extension,
    moodle,
  }) => {
    const courseRequests = moodle.requestsTo(COURSE_PATH).length

    const page = await openWebsite(extension)
    await page.bringToFront()

    await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)
    expect(await extension.badgeColor()).toEqual(WARNING_BADGE_COLOR)
    const storage = await extension.storage()
    expect(storage.backgroundScanNeedsLogin).toBe(true)
    expect(storage.nUpdates).toBe(UPDATES_BEFORE_LOGOUT)
    expect(moodle.requestsTo(COURSE_PATH)).toHaveLength(courseRequests + 1)

    const popup = await extension.openPopup(page)
    await expect(popup.unsupportedView).toBeVisible()
    await expect(popup.backgroundScanLoginHint).toBeVisible()
    await expect(popup.page.getByText(/There are\s+2\s+updates\s+to your courses/)).toBeVisible()
    await popup.page.close()

    const otherWebsite = await extension.context.newPage()
    await otherWebsite.goto(EXTERNAL_ORIGIN)
    await extension.waitForContentScript(otherWebsite)
    await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)
    expect(moodle.requestsTo(COURSE_PATH)).toHaveLength(courseRequests + 1)
  })

  test("keeps a known total that is stored without the number of each course", async ({
    extension,
  }) => {
    // What the released version has stored when the extension is updated
    await extension.setStorage({ nUpdatesByCourseLink: {} })

    const page = await openWebsite(extension)
    await page.bringToFront()

    await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)
    const storage = await extension.storage()
    expect(storage.nUpdates).toBe(UPDATES_BEFORE_LOGOUT)
    expect(storage.nUpdatesByCourseLink).toEqual({})
  })

  test("removes the warning once the courses can be scanned again", async ({
    extension,
    moodle,
  }) => {
    const website = await openWebsite(extension)
    await website.bringToFront()
    await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)
    await website.close()

    // The student logs in and opens a course. Meanwhile a file was added to another course.
    moodle.loggedOut = false
    moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })
    const course = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    await course.bringToFront()

    await expect
      .poll(async () => (await extension.storage()).backgroundScanNeedsLogin, {
        timeout: SCAN_TIMEOUT_MS,
      })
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

  test("removes the warning when the student can no longer open any known course", async ({
    extension,
    moodle,
  }) => {
    const website = await extension.context.newPage()
    await website.goto(EXTERNAL_ORIGIN)
    await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)

    // The student logs in after the semester has ended and was removed from all courses
    moodle.loggedOut = false
    moodle.override(COURSE_PATH, { redirect: `${MOODLE_ORIGIN}${ENROLMENT_PATH}` })
    moodle.override(ENROLMENT_PATH, { file: "profile.html" })
    const activity = await extension.openMoodlePage(SUPPORTED_ACTIVITY_PAGE)
    await expect.poll(async () => (await extension.storage()).backgroundScanNeedsLogin).toBe(false)

    // The next page must not start another scan
    const courseRequests = moodle.requestsTo(COURSE_PATH).length
    await extension.reload(activity)
    await activity.waitForTimeout(1500)
    expect(moodle.requestsTo(COURSE_PATH)).toHaveLength(courseRequests)
  })

  test("removes the warning when background scanning is switched off", async ({ extension }) => {
    const website = await openWebsite(extension)
    await website.bringToFront()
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

  test("hides the warning once it is switched off in the options", async ({
    extension,
    moodle,
  }) => {
    const website = await openWebsite(extension)
    await website.bringToFront()
    await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)

    const popup = await extension.openPopup(website)
    const optionsPagePromise = extension.context.waitForEvent("page")
    await popup.backgroundScanLoginHint.getByText("options").click()
    const optionsPage = await optionsPagePromise
    const loginWarningOption = optionsPage.locator("#warnAboutMissingLogin")
    await expect(loginWarningOption).toBeChecked()
    await loginWarningOption.uncheck()

    await expect.poll(() => extension.badgeText()).toBe(UPDATES_BEFORE_LOGOUT.toString())
    await expect(popup.backgroundScanLoginHint).toBeHidden()

    // The next scan still runs but does not warn again
    const courseRequests = moodle.requestsTo(COURSE_PATH).length
    await extension.triggerBackgroundScan()
    await expect.poll(() => moodle.requestsTo(COURSE_PATH).length).toBe(courseRequests + 1)
    await website.waitForTimeout(1500)
    expect(await extension.badgeText()).toBe(UPDATES_BEFORE_LOGOUT.toString())
    expect((await extension.storage()).backgroundScanNeedsLogin).toBe(false)
  })

  test("does not warn when background scanning is switched off", async ({ extension, moodle }) => {
    const courseRequests = moodle.requestsTo(COURSE_PATH).length
    await extension.setOptions({ enableBackgroundScanning: false })

    const website = await openWebsite(extension)
    await website.bringToFront()
    await expect.poll(() => extension.badgeText()).toBe(UPDATES_BEFORE_LOGOUT.toString())

    expect(moodle.requestsTo(COURSE_PATH)).toHaveLength(courseRequests)
    expect((await extension.storage()).lastBackgroundScanMillis).toBe(0)
    expect(await extension.badgeColor()).toEqual(DEFAULT_BADGE_COLOR)
    expect((await extension.storage()).backgroundScanNeedsLogin).toBeFalsy()
    const popup = await extension.openPopup(website)
    await expect(popup.unsupportedView).toBeVisible()
    await expect(popup.backgroundScanLoginHint).toBeHidden()
  })
})

test("warns when Moodle shows the courses to a guest after the session expired", async ({
  extension,
  moodle,
}) => {
  await extension.watchDashboardCourses()
  await extension.setStorage({ nUpdates: 2 })
  const courseRequests = moodle.requestsTo(COURSE_PATH).length
  moodle.showsPagesToGuest = true

  const website = await extension.context.newPage()
  await website.goto(EXTERNAL_ORIGIN)
  await extension.waitForContentScript(website)
  await extension.triggerBackgroundScan()

  await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)
  expect((await extension.storage()).nUpdates).toBe(2)
  expect(moodle.requestsTo(COURSE_PATH)).toHaveLength(courseRequests + 1)
  const popup = await extension.openPopup(website)
  await expect(popup.backgroundScanLoginHint).toBeVisible()
  await popup.page.close()

  // A guest opening a course is not a reason to scan again, a student who logged in is
  await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  await website.waitForTimeout(1500)
  expect(moodle.requestsTo(COURSE_PATH)).toHaveLength(courseRequests + 2)
  expect((await extension.storage()).backgroundScanNeedsLogin).toBe(true)

  moodle.showsPagesToGuest = false
  await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  await expect
    .poll(async () => (await extension.storage()).backgroundScanNeedsLogin, {
      timeout: SCAN_TIMEOUT_MS,
    })
    .toBe(false)
})

test("does not request courses while the student is logging in", async ({ extension, moodle }) => {
  await extension.watchDashboardCourses()
  const courseRequests = moodle.requestsTo(COURSE_PATH).length
  moodle.override(LOGIN_PATH, { body: '<form id="login"><input type="password" /></form>' })
  await extension.setStorage({ lastBackgroundScanMillis: 0 })

  const loginPage = await extension.openMoodlePage(LOGIN_PATH)
  await loginPage.waitForTimeout(1500)
  expect(moodle.requestsTo(COURSE_PATH)).toHaveLength(courseRequests)

  await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await expect.poll(() => moodle.requestsTo(COURSE_PATH).length).toBeGreaterThan(courseRequests)
})

test("no longer counts a course that was deleted", async ({ extension, moodle }) => {
  await extension.watchDashboardCourses()
  const { overviewCourseLinks } = await extension.storage()
  const deletedCourse = `${MOODLE_ORIGIN}${DELETED_COURSE}`
  moodle.override(DELETED_COURSE, { status: 404 })
  moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })
  await extension.setStorage({
    overviewCourseLinks: [deletedCourse, ...overviewCourseLinks],
    lastBackgroundScanMillis: 0,
  })

  const page = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await page.bringToFront()

  await expect.poll(() => extension.badgeText(), { timeout: SCAN_TIMEOUT_MS }).toBe("1")
  const storage = await extension.storage()
  expect(Object.keys(storage.nUpdatesByCourseLink ?? {})).toEqual(overviewCourseLinks)
  expect(storage.backgroundScanNeedsLogin).toBe(false)
})

test("keeps the known total when the session ends after a course was requested", async ({
  extension,
  moodle,
}) => {
  await extension.watchDashboardCourses()
  const counts = {
    [`${MOODLE_ORIGIN}${STATISTICS_COURSE}`]: 2,
    [`${MOODLE_ORIGIN}${MARINE_BIOLOGY_COURSE}`]: 2,
  }
  // The first course has one update less than is known, the second one asks for a login
  moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })
  moodle.override(MARINE_BIOLOGY_COURSE, { redirect: `${MOODLE_ORIGIN}${LOGIN_PATH}` })
  moodle.override(LOGIN_PATH, { body: "<html><body>Log in</body></html>" })
  await extension.setStorage({
    overviewCourseLinks: Object.keys(counts),
    nUpdatesByCourseLink: counts,
    nUpdates: 4,
    lastBackgroundScanMillis: 0,
  })

  const page = await openWebsite(extension)
  await page.bringToFront()

  await expect.poll(() => extension.badgeText()).toBe(LOGIN_REQUIRED_BADGE)
  await page.waitForTimeout(TIME_FOR_A_REQUEST_MS)
  const storage = await extension.storage()
  expect(storage.nUpdates).toBe(4)
  expect(storage.nUpdatesByCourseLink).toEqual(counts)
})

test("skips enrolment redirects with a login URL in the query string", async ({
  extension,
  moodle,
}) => {
  await extension.watchDashboardCourses()
  // One course asks to enrol again and names the login page only as a parameter
  moodle.override(MARINE_BIOLOGY_COURSE, {
    redirect: `${MOODLE_ORIGIN}/enrol/index.php?id=101&next=/login/index.php`,
  })
  moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })
  await extension.setStorage({ lastBackgroundScanMillis: 0 })

  const page = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await page.bringToFront()

  await expect.poll(() => extension.badgeText(), { timeout: SCAN_TIMEOUT_MS }).toBe("1")
  expect(await extension.badgeColor()).toEqual(DEFAULT_BADGE_COLOR)
  expect((await extension.storage()).backgroundScanNeedsLogin).toBe(false)
})

test("does not ask for a login when Moodle asks a logged in student for a new password", async ({
  extension,
  moodle,
}) => {
  await extension.watchDashboardCourses()
  moodle.override(COURSE_PATH, { redirect: `${MOODLE_ORIGIN}${CHANGE_PASSWORD_PATH}` })
  moodle.override(CHANGE_PASSWORD_PATH, { file: "profile.html" })
  const courseRequests = moodle.requestsTo(COURSE_PATH).length
  const { overviewCourseLinks } = await extension.storage()
  await extension.setStorage({ lastBackgroundScanMillis: 0 })

  await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await expect
    .poll(() => moodle.requestsTo(COURSE_PATH).length)
    .toBe(courseRequests + overviewCourseLinks.length)
  await expect
    .poll(async () => (await extension.storage()).lastBackgroundScanMillis)
    .toBeGreaterThan(0)

  expect((await extension.storage()).backgroundScanNeedsLogin).toBe(false)
  expect(await extension.badgeText()).toBe("")
})

test("does not ask for a login when Moodle cannot be reached", async ({ extension, moodle }) => {
  await extension.watchDashboardCourses()
  const courseRequests = moodle.requestsTo(COURSE_PATH).length
  moodle.override(COURSE_PATH, { networkError: true })
  await extension.setStorage({ lastBackgroundScanMillis: 0 })

  const page = await extension.openMoodlePage(UNSUPPORTED_MOODLE_PAGE)
  await page.bringToFront()
  await expect.poll(() => moodle.requestsTo(COURSE_PATH).length).toBeGreaterThan(courseRequests)
  await page.waitForTimeout(TIME_FOR_A_REQUEST_MS)

  expect((await extension.storage()).lastBackgroundScanMillis).toBeGreaterThan(0)
  expect((await extension.storage()).backgroundScanNeedsLogin).toBeFalsy()
  expect(await extension.badgeText()).toBe("")
  const popup = await extension.openPopup(page)
  await expect(popup.unsupportedView).toBeVisible()
  await expect(popup.backgroundScanLoginHint).toBeHidden()
})

test.describe("updates found in several courses", () => {
  const COURSE_WITH_TWO_UPDATES = MARINE_BIOLOGY_COURSE
  const COURSE_WITH_ONE_UPDATE = STATISTICS_COURSE
  const COURSE_WITHOUT_UPDATES = `${COURSE_PATH}?id=103`
  const UNWATCHED_COURSE = `${COURSE_PATH}?id=104`
  const SECTION_OF_COURSE = `${COURSE_WITH_TWO_UPDATES}&section=1`

  async function scanCourses(extension: Extension, expectedUpdates: number): Promise<void> {
    const website = await extension.context.newPage()
    await website.goto(EXTERNAL_ORIGIN)
    await extension.waitForContentScript(website)
    await extension.triggerBackgroundScan()
    await expect
      .poll(() => extension.badgeText(), { timeout: SCAN_TIMEOUT_MS })
      .toBe(expectedUpdates.toString())
  }

  async function openAndScanPage(extension: Extension, path: string): Promise<Page> {
    const scansBefore = (await extension.messages("SCAN_RESULT")).length
    const page = await extension.openMoodlePage(path)
    await expect
      .poll(async () => (await extension.messages("SCAN_RESULT")).length)
      .toBeGreaterThan(scansBefore)
    return page
  }

  async function expectTotalOnOtherWebsite(extension: Extension, total: number): Promise<void> {
    const website = await extension.context.newPage()
    await website.goto(EXTERNAL_ORIGIN)
    await extension.waitForContentScript(website)
    await expect.poll(() => extension.badgeText()).toBe(total.toString())
    expect((await extension.storage()).nUpdates).toBe(total)
    await website.close()
  }

  test.beforeEach(async ({ extension }) => {
    await extension.watchDashboardCourses()
  })

  test("opening a course without updates keeps the total", async ({ extension, moodle }) => {
    moodle.override(COURSE_WITH_ONE_UPDATE, { file: STATISTICS_COURSE_UPDATE })
    await scanCourses(extension, 1)

    const course = await openAndScanPage(extension, COURSE_WITHOUT_UPDATES)

    expect(await extension.badgeText(course)).toBe("")
    await expectTotalOnOtherWebsite(extension, 1)
  })

  test("a course page only changes the share of its own course", async ({ extension, moodle }) => {
    moodle.override(COURSE_WITH_TWO_UPDATES, { file: MARINE_BIOLOGY_COURSE_UPDATE })
    moodle.override(COURSE_WITH_ONE_UPDATE, { file: STATISTICS_COURSE_UPDATE })
    await scanCourses(extension, 3)

    const course = await openAndScanPage(extension, COURSE_WITH_TWO_UPDATES)
    await expect.poll(() => extension.badgeText(course)).toBe("2")
    await expectTotalOnOtherWebsite(extension, 3)

    const popup = await extension.openPopup(course)
    await popup.page.getByText("Mark as seen", { exact: true }).click()
    await expect.poll(() => extension.badgeText(course)).toBe("")
    await expectTotalOnOtherWebsite(extension, 1)

    const otherCourse = await openAndScanPage(extension, COURSE_WITH_ONE_UPDATE)
    const otherPopup = await extension.openPopup(otherCourse)
    await otherPopup.onlyNewCheckbox.check()
    await otherPopup.download()
    await expect.poll(async () => (await extension.storage()).nUpdates).toBe(0)
  })

  test("sections and courses that are not watched keep the total", async ({
    extension,
    moodle,
  }) => {
    moodle.override(SECTION_OF_COURSE, { file: "section-5101.html" })
    moodle.override(COURSE_WITH_TWO_UPDATES, { file: MARINE_BIOLOGY_COURSE_UPDATE })
    await scanCourses(extension, 2)

    await openAndScanPage(extension, SECTION_OF_COURSE)
    await expectTotalOnOtherWebsite(extension, 2)
    await openAndScanPage(extension, UNWATCHED_COURSE)
    await expectTotalOnOtherWebsite(extension, 2)
  })

  test("returning to an open dashboard keeps the total of a newer scan", async ({
    extension,
    moodle,
  }) => {
    const dashboard = await openAndScanPage(extension, DASHBOARD)
    moodle.override(COURSE_WITH_ONE_UPDATE, { file: STATISTICS_COURSE_UPDATE })
    await scanCourses(extension, 1)

    await dashboard.bringToFront()

    await expectTotalOnOtherWebsite(extension, 1)
  })
})

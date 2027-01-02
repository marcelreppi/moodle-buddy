import { expect, test } from "../support/fixtures"
import { EXTERNAL_ORIGIN } from "../support/fakeMoodle"
import { MOODLE_ORIGIN } from "../support/site"
import { DASHBOARD, MARINE_BIOLOGY_COURSE, STATISTICS_COURSE } from "../support/moodleFixture"
import { COMMANDS } from "../../src/shared/constants"
import type { CourseData } from "../../src/types"

test.describe("pages the extension has nothing to offer on", () => {
  test("a website that is not Moodle", async ({ extension }) => {
    const page = await extension.context.newPage()
    await page.goto(`${EXTERNAL_ORIGIN}/`)
    await extension.waitForContentScript(page)
    const popup = await extension.openPopup(page)

    await expect(popup.unsupportedView).toBeVisible()
    // The extension has not seen a Moodle yet, so it cannot link to one
    await expect(popup.page.getByText("Open one of your Moodle pages")).toBeVisible()
    await expect(popup.page.getByText("Go to my Moodle")).toBeHidden()
    await expect(popup.errorView).toBeHidden()
    expect((await extension.storage()).courseData).toEqual({})
  })

  test("a Moodle page without files, after a course was visited", async ({ extension }) => {
    const course = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    await course.close()

    const page = await extension.openMoodlePage("/user/profile.php?id=7")
    const popup = await extension.openPopup(page)

    await expect(popup.unsupportedView).toBeVisible()
    await expect(popup.page.getByText("Go to my Moodle")).toBeVisible()
    await expect(popup.page.getByText("on your university's Moodle page")).toBeVisible()
    await expect(popup.errorView).toBeHidden()
  })

  test("keeps the detected Moodle address on Moodle pages it does not know", async ({
    extension,
  }) => {
    // The URL of a profile, grades or calendar page matches none of the known patterns, so no
    // Moodle address can be derived from it. The stored address must stay as it is.
    const course = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    await expect
      .poll(async () => (await extension.storage()).options.defaultMoodleURL)
      .toBe(`${MOODLE_ORIGIN}/my`)
    await course.close()

    const page = await extension.openMoodlePage("/user/profile.php?id=7")
    const popup = await extension.openPopup(page)
    await expect(popup.unsupportedView).toBeVisible()

    expect((await extension.storage()).options.defaultMoodleURL).toBe(`${MOODLE_ORIGIN}/my`)
  })

  test("a tab that extensions cannot run in", async ({ extension }) => {
    // No content script runs on the new tab page, chrome:// pages, the web store and the
    // extension's own pages, so the popup gets no answer from the tab.
    const page = await extension.openOptionsPage()
    const popup = await extension.openPopup(page)

    await expect(popup.unsupportedView).toBeVisible({ timeout: 5000 })
    await expect(popup.loadingSpinner).toBeHidden()
  })
})

test.describe("logged out", () => {
  test("a course link that leads to the login page shows the unsupported state", async ({
    extension,
    moodle,
  }) => {
    moodle.loggedOut = true
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    expect(page.url()).toBe(`${MOODLE_ORIGIN}/login/index.php`)
    const popup = await extension.openPopup(page)

    await expect(popup.unsupportedView).toBeVisible()
    await expect(popup.errorView).toBeHidden()
    expect((await extension.storage()).courseData).toEqual({})
  })

  test("a dashboard whose courses cannot be read any more shows no courses", async ({
    extension,
    moodle,
  }) => {
    // The dashboard itself loaded, then the session ended before course requests ran
    moodle.loggedOut = true
    moodle.override(DASHBOARD, { file: "dashboard.html" })
    const page = await extension.openMoodlePage(DASHBOARD)
    const popup = await extension.openPopup(page)

    await expect(popup.page.getByText("No courses found")).toBeVisible()
    await expect(popup.errorView).toBeHidden()
    expect((await extension.storage()).courseData).toEqual({})
  })
})

test.describe("Moodle errors", () => {
  test("an error page under a course address is scanned without a crash", async ({ extension }) => {
    const page = await extension.openMoodlePage("/course/view.php?id=404")
    const popup = await extension.openPopup(page)

    expect(await popup.waitForScan()).toBe(0)
    await expect(popup.downloadButton).toBeDisabled()
    await expect(popup.errorView).toBeHidden()
  })

  test("a course that answers with a server error does not break the dashboard", async ({
    extension,
    moodle,
  }) => {
    moodle.override(STATISTICS_COURSE, { status: 500, body: "Internal Server Error" })
    const page = await extension.openMoodlePage(DASHBOARD)
    const popup = await extension.openPopup(page)

    const courses = await popup.waitForCourses()
    expect(courses).toContain("Marine Biology 101")
    expect(courses).toContain("Empty Seminar")
    await expect(popup.errorView).toBeHidden()
  })

  test("a course that cannot be reached is left out of the dashboard", async ({
    extension,
    moodle,
  }) => {
    moodle.override(STATISTICS_COURSE, { networkError: true })
    const page = await extension.openMoodlePage(DASHBOARD)
    // The popup is opened while the dashboard is still being scanned
    const popup = await extension.openPopup(page)

    expect(await popup.waitForCourses()).toEqual(["Marine Biology 101", "Empty Seminar"])
    await expect(popup.errorView).toBeHidden()
  })

  test("a course that cannot be reached is left out when the popup is opened later", async ({
    extension,
    moodle,
  }) => {
    // The dashboard scan skips a course that cannot be fetched and finishes with the other
    // courses. A popup that is opened after the scan shows them, like one that was open during
    // the scan (see the test above).
    moodle.override(STATISTICS_COURSE, { networkError: true })
    const page = await extension.openMoodlePage(DASHBOARD)
    await expect.poll(() => extension.messages("SCAN_RESULT"), { timeout: 20_000 }).toHaveLength(1)
    const popup = await extension.openPopup(page)

    await expect(popup.page.getByRole("button", { name: "Download all" })).toBeVisible({
      timeout: 5000,
    })
    expect(await popup.waitForCourses()).toEqual(["Marine Biology 101", "Empty Seminar"])
  })

  test("a course whose scan fails before the popup opens shows the error view", async ({
    extension,
  }) => {
    const courseLink = `${MOODLE_ORIGIN}${MARINE_BIOLOGY_COURSE}`
    const nonIterableSeenResources = 1
    // Non-iterable stored data makes page.scan() reject during tracking before the popup opens.
    const corruptedCourseData = {
      seenResources: nonIterableSeenResources,
    } as unknown as CourseData
    await extension.setStorage({
      courseData: {
        [courseLink]: corruptedCourseData,
      },
    })

    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    await expect.poll(() => extension.messages(COMMANDS.ERROR_VIEW)).toHaveLength(1)

    const popup = await extension.openPopup(page)

    await expect(popup.errorView).toBeVisible()
    await expect(popup.loadingSpinner).toBeHidden()
    await expect(popup.page.getByText("Scanning course...")).toBeHidden()
  })
})

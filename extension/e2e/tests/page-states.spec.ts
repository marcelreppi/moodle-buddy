import { expect, test } from "../support/fixtures"
import { EXTERNAL_ORIGIN } from "../support/fakeMoodle"
import { MOODLE_ORIGIN } from "../support/site"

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
    const course = await extension.openMoodlePage("/course/view.php?id=101")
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
    const course = await extension.openMoodlePage("/course/view.php?id=101")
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
    // BUG: on tabs without the content script (new tab page, chrome:// pages, the web store,
    // the extension's own pages) the popup asks the tab for its state, gets no answer and shows
    // the loading spinner forever instead of "This is an unsupported webpage".
    test.fail()

    const page = await extension.openOptionsPage()
    const popup = await extension.openPopup(page)

    await expect(popup.unsupportedView).toBeVisible({ timeout: 5000 })
  })
})

test.describe("logged out", () => {
  test("a course link that leads to the login page shows the unsupported state", async ({
    extension,
    moodle,
  }) => {
    moodle.loggedOut = true
    const page = await extension.openMoodlePage("/course/view.php?id=101")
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
    const page = await extension.openMoodlePage("/my/")
    // The session ends after the dashboard was loaded: every course redirects to the login page
    moodle.loggedOut = true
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
    moodle.override("/course/view.php?id=102", { status: 500, body: "Internal Server Error" })
    const page = await extension.openMoodlePage("/my/")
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
    moodle.override("/course/view.php?id=102", { networkError: true })
    const page = await extension.openMoodlePage("/my/")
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
    moodle.override("/course/view.php?id=102", { networkError: true })
    const page = await extension.openMoodlePage("/my/")
    await expect.poll(() => extension.messages("SCAN_RESULT"), { timeout: 20_000 }).toHaveLength(1)
    const popup = await extension.openPopup(page)

    await expect(popup.page.getByRole("button", { name: "Download all" })).toBeVisible({
      timeout: 5000,
    })
    expect(await popup.waitForCourses()).toEqual(["Marine Biology 101", "Empty Seminar"])
  })
})

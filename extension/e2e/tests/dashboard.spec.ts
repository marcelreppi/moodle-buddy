import { expect, test } from "../support/fixtures"
import { MOODLE_ORIGIN } from "../support/site"
import {
  DASHBOARD,
  MARINE_BIOLOGY_COURSE,
  MARINE_BIOLOGY_COURSE_UPDATE,
  MARINE_BIOLOGY_DOWNLOADS,
  STATISTICS_COURSE,
  STATISTICS_COURSE_UPDATE,
} from "../support/moodleFixture"

const courseLink = (id: number) => `${MOODLE_ORIGIN}/course/view.php?id=${id}`

const EXERCISE_SHEET_3 = "/mod/resource/view.php?id=1024"
const EXERCISE_SHEET_3_FILE = "/pluginfile.php/6024/mod_resource/content/1/exercise-sheet-3.pdf"
const LECTURE_2_SLIDES = "Lecture 2 slides"
const LECTURE_3_FILE = "/pluginfile.php/6015/mod_resource/content/1/lecture-03.pdf"
const FIELD_GUIDE_FILE = "/pluginfile.php/6008/mod_label/intro/field-guide.pdf"
const TIME_TO_SHOW_PROGRESS_MS = 500
const UPDATE_DOT = "div.rounded-full.bg-mb-red"

test("lists the courses of the dashboard on the first visit", async ({ extension, moodle }) => {
  const page = await extension.openMoodlePage(DASHBOARD)
  const popup = await extension.openPopup(page)

  await expect(popup.page.getByText("Scanning courses for updates...")).toBeVisible()
  expect(await popup.waitForCourses()).toEqual([
    "Marine Biology 101",
    "Statistics Basics",
    "Empty Seminar",
  ])
  for (const card of await popup.courseCards.all()) {
    await expect(card).toContainText("Scanned for the first time.")
  }

  // Every course page is fetched once, although the dashboard links to it several times.
  // The link inside a hidden part of the dashboard is ignored.
  expect(moodle.requestsTo(MARINE_BIOLOGY_COURSE)).toHaveLength(1)
  expect(moodle.requestsTo("/course/view.php?id=199")).toEqual([])

  const storage = await extension.storage()
  expect(storage.overviewCourseLinks).toEqual([courseLink(101), courseLink(102), courseLink(103)])
  expect(Object.keys(storage.courseData).sort()).toEqual([
    courseLink(101),
    courseLink(102),
    courseLink(103),
  ])
  expect(await extension.badgeText(page)).toBe("")
})

test.describe("on a later visit", () => {
  test.beforeEach(async ({ extension, moodle }) => {
    // First visit: the extension gets to know the three courses
    await extension.watchDashboardCourses()

    // Then "Exercise sheet 3" is added to Statistics Basics
    moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })
  })

  test("shows the course with a new file first and downloads just that file", async ({
    extension,
  }) => {
    const page = await extension.openMoodlePage(DASHBOARD)
    const popup = await extension.openPopup(page)

    expect(await popup.waitForCourses()).toEqual([
      "Statistics Basics",
      "Marine Biology 101",
      "Empty Seminar",
    ])
    const statistics = popup.courseCard("Statistics Basics")
    await expect(statistics).toContainText("1 new resource")
    await expect(popup.courseCard("Marine Biology 101")).toContainText("No new updates")
    await expect(popup.courseCard("Empty Seminar")).toContainText("No new updates")
    await expect.poll(() => extension.badgeText(page)).toBe("1")

    await statistics.getByText("Show details").click()
    await expect(statistics).toContainText("Exercise sheet 3 (File)")

    await statistics.getByRole("button", { name: "Download new resources" }).click()
    await extension.expectDownloads(["Statistics Basics/Exercise sheet 3.pdf"])
    await expect(statistics).toContainText("No new updates")
    await expect.poll(() => extension.badgeText(page)).toBe("")
  })

  test("forgets the update when the course is marked as seen", async ({ extension }) => {
    const page = await extension.openMoodlePage(DASHBOARD)
    const popup = await extension.openPopup(page)
    await popup.waitForCourses()
    const statistics = popup.courseCard("Statistics Basics")
    await expect(statistics).toContainText("1 new resource")

    // Icon buttons of a course with updates: download course, mark as seen, open course
    await statistics.getByRole("button").nth(1).click()
    await expect(statistics).toContainText("No new updates")
    await expect.poll(() => extension.badgeText(page)).toBe("")

    await extension.reload(page)
    const nextPopup = await extension.openPopup(page)
    await nextPopup.waitForCourses()
    await expect(nextPopup.courseCard("Statistics Basics")).toContainText("No new updates")
    expect(extension.downloadedFiles()).toEqual([])
  })

  test("keeps failed files on the affected course after Download all", async ({
    extension,
    moodle,
  }) => {
    const page = await extension.openMoodlePage(DASHBOARD)
    const popup = await extension.openPopup(page)
    await popup.waitForCourses()
    moodle.override("/mod/resource/view.php?id=1010", { status: 404 })
    moodle.override("/pluginfile.php/6008/mod_label/intro/field-guide.pdf", {
      redirect: `${MOODLE_ORIGIN}/login/index.php`,
    })
    const downloadAll = popup.page.getByRole("button", { name: "Download all" })
    await downloadAll.click()
    const biology = popup.courseCard("Marine Biology 101")
    await biology.locator("summary").click()
    await expect(downloadAll).toBeEnabled()
    await expect(biology.getByRole("alert")).toBeVisible()
    await expect(popup.page.getByRole("alert")).toHaveCount(1)
    await expect(biology.locator("details")).toContainText("Login required.")
    await expect(biology.locator("details")).toContainText("field-guide.pdf")
    await expect(biology.locator("details")).toContainText("The file could not be found.")
    await expect(biology.locator("details")).toContainText("Lecture 2 slides")
    await expect(popup.courseCard("Statistics Basics").locator("summary")).toHaveCount(0)
  })

  test("keeps announcing a new file that could not be downloaded after the session expired", async ({
    extension,
    moodle,
  }) => {
    const page = await extension.openMoodlePage(DASHBOARD)
    const popup = await extension.openPopup(page)
    await popup.waitForCourses()
    const statistics = popup.courseCard("Statistics Basics")
    const downloadNew = statistics.getByRole("button", { name: "Download new resources" })

    moodle.loggedOut = true
    await downloadNew.click()

    await expect(statistics.getByRole("alert")).toContainText("Moodle asked you to log in again")
    await expect(statistics).toContainText("1 new resource")
    await expect(downloadNew).toBeEnabled()
    await expect.poll(() => extension.badgeText(page)).toBe("1")
    expect(extension.downloadedFiles()).toEqual([])

    // The student logs in again and comes back to the dashboard
    moodle.loggedOut = false
    await extension.reload(page)
    const nextPopup = await extension.openPopup(page)
    await nextPopup.waitForCourses()
    const statisticsAfterLogin = nextPopup.courseCard("Statistics Basics")
    await expect(statisticsAfterLogin).toContainText("1 new resource")

    await statisticsAfterLogin.getByRole("button", { name: "Download new resources" }).click()
    await extension.expectDownloads(["Statistics Basics/Exercise sheet 3.pdf"])
    await expect(statisticsAfterLogin).toContainText("No new updates")
    await expect.poll(() => extension.badgeText(page)).toBe("")
  })

  test("marks only the saved files as seen when one file of a course download fails", async ({
    extension,
    moodle,
  }) => {
    const page = await extension.openMoodlePage(DASHBOARD)
    const popup = await extension.openPopup(page)
    await popup.waitForCourses()
    const statistics = popup.courseCard("Statistics Basics")
    moodle.override(EXERCISE_SHEET_3, { status: 404 })

    await statistics.getByRole("button").first().click()

    await extension.expectDownloads([
      "Statistics Basics/Dataset description.xlsx",
      "Statistics Basics/Formula sheet.pdf",
    ])
    await expect(statistics.locator("summary")).toContainText("1 file couldn't be downloaded")
    await expect(statistics).toContainText("1 new resource")
    await expect(statistics.getByRole("button", { name: "Download new resources" })).toBeEnabled()
    await statistics.getByText("Show details").click()
    await expect(statistics).toContainText("Exercise sheet 3 (File)")
    await expect.poll(() => extension.badgeText(page)).toBe("1")

    await extension.reload(page)
    const nextPopup = await extension.openPopup(page)
    await nextPopup.waitForCourses()
    await expect(nextPopup.courseCard("Statistics Basics")).toContainText("1 new resource")
    const { courseData } = await extension.storage()
    expect(courseData[courseLink(102)].newResources).toEqual([MOODLE_ORIGIN + EXERCISE_SHEET_3])
  })

  test("marks a file as seen that is saved after the dashboard was closed", async ({
    extension,
    moodle,
  }) => {
    let release!: () => void
    const waitFor = new Promise<void>((resolve) => {
      release = resolve
    })
    moodle.override(EXERCISE_SHEET_3_FILE, {
      waitFor,
      body: "late",
      contentType: "application/pdf",
    })
    const page = await extension.openMoodlePage(DASHBOARD)
    const popup = await extension.openPopup(page)
    await popup.waitForCourses()
    const statistics = popup.courseCard("Statistics Basics")

    await statistics.getByRole("button", { name: "Download new resources" }).click()
    await expect.poll(() => moodle.requestsTo(EXERCISE_SHEET_3_FILE).length).toBeGreaterThan(0)
    await popup.page.close()
    await page.close()
    const whileDownloading = await extension.storage()
    expect(whileDownloading.courseData[courseLink(102)].newResources).toEqual([
      MOODLE_ORIGIN + EXERCISE_SHEET_3,
    ])
    expect(whileDownloading.nUpdates).toBe(1)
    release()

    await extension.expectDownloads(["Statistics Basics/Exercise sheet 3.pdf"])
    await expect
      .poll(async () => (await extension.storage()).courseData[courseLink(102)].newResources)
      .toEqual([])
    // The number that the icon shows on other pages, before Moodle is opened again
    await expect.poll(async () => (await extension.storage()).nUpdates).toBe(0)
    expect((await extension.storage()).nUpdatesByCourseLink?.[courseLink(102)]).toBe(0)
    const nextPage = await extension.openMoodlePage(DASHBOARD)
    const nextPopup = await extension.openPopup(nextPage)
    await nextPopup.waitForCourses()
    await expect(nextPopup.courseCard("Statistics Basics")).toContainText("No new updates")
  })

  test("downloads all courses with one click", async ({ extension }) => {
    const page = await extension.openMoodlePage(DASHBOARD)
    const popup = await extension.openPopup(page)
    await popup.waitForCourses()

    await popup.page.getByRole("button", { name: "Download all" }).click()

    await extension.expectDownloads([
      ...MARINE_BIOLOGY_DOWNLOADS,
      "Statistics Basics/Dataset description.xlsx",
      "Statistics Basics/Exercise sheet 3.pdf",
      "Statistics Basics/Formula sheet.pdf",
    ])
    // The button is released once the last course, which has no files, is through
    await expect(popup.page.getByRole("button", { name: "Download all" })).toBeEnabled()
    // Downloaded files count as seen
    await expect.poll(() => extension.badgeText(page)).toBe("")
    await expect(popup.courseCard("Statistics Basics")).toContainText("No new updates")
  })

  test("stops announcing a new file once the whole course was downloaded", async ({
    extension,
  }) => {
    const page = await extension.openMoodlePage(DASHBOARD)
    const popup = await extension.openPopup(page)
    await popup.waitForCourses()
    const statistics = popup.courseCard("Statistics Basics")
    await expect(statistics).toContainText("1 new resource")

    await statistics.getByRole("button").first().click()
    await extension.expectDownloads([
      "Statistics Basics/Dataset description.xlsx",
      "Statistics Basics/Exercise sheet 3.pdf",
      "Statistics Basics/Formula sheet.pdf",
    ])
    await expect.poll(() => extension.badgeText(page)).toBe("")

    await expect(statistics).toContainText("No new updates", { timeout: 8000 })
  })
})

test("explains the red dot of a course whose new file was downloaded while another file is back", async ({
  extension,
  moodle,
}) => {
  const coursePage = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  const courseWithoutLecture = await coursePage.evaluate((name) => {
    const copy = document.documentElement.cloneNode(true) as HTMLElement
    const module = copy.querySelector(`[data-activityname="${name}"]`)?.closest("li.activity")
    if (!module) {
      throw new Error("Missing lecture in course fixture")
    }
    module.remove()
    return copy.outerHTML
  }, LECTURE_2_SLIDES)
  await coursePage.close()
  // The lecture is known, then gone, then back together with a new file and a new activity
  await extension.watchDashboardCourses()
  moodle.override(MARINE_BIOLOGY_COURSE, { body: courseWithoutLecture })
  await extension.watchDashboardCourses()
  moodle.override(MARINE_BIOLOGY_COURSE, { file: MARINE_BIOLOGY_COURSE_UPDATE })

  let releaseLecture3!: () => void
  const waitFor = new Promise<void>((resolve) => {
    releaseLecture3 = resolve
  })
  moodle.override(LECTURE_3_FILE, { waitFor, body: "slides", contentType: "application/pdf" })

  const page = await extension.openMoodlePage(DASHBOARD)
  const popup = await extension.openPopup(page)
  await popup.waitForCourses()
  const biology = popup.courseCard("Marine Biology 101")
  await expect(biology).toContainText("1 new resource")
  await expect(biology).toContainText("1 reappeared resource")
  await expect(biology).toContainText("1 new activity")

  await biology.getByRole("button", { name: "Download new resources" }).click()
  // The progress bar takes the place of the explanation, so the dot is not shown either
  await expect(biology.getByRole("progressbar")).toBeVisible()
  await expect.poll(() => moodle.requestsTo(LECTURE_3_FILE).length).toBeGreaterThan(0)
  await expect(biology).not.toContainText("reappeared resource")
  await expect(biology.locator(UPDATE_DOT)).toHaveCount(0)
  releaseLecture3()
  await extension.expectDownloads(["Marine Biology 101/Lecture 3 slides.pdf"])

  await expect(biology.getByRole("progressbar")).toHaveCount(0)
  await expect(biology).toContainText("1 reappeared resource")
  await expect(biology).not.toContainText("new resource")
  await expect(biology).not.toContainText("new activity")
  await expect(biology.locator(UPDATE_DOT)).toBeVisible()
  await expect(biology.getByRole("button", { name: /Download/ })).toHaveCount(0)
  await biology.getByText("Show details").click()
  await expect(biology).toContainText(`${LECTURE_2_SLIDES} (File)`)
  await expect.poll(() => extension.badgeText(page)).toBe("1")

  // Icon buttons of a course with updates: download course, mark as seen, open course
  await expect(biology.getByRole("button")).toHaveCount(3)
  await biology.getByRole("button").nth(1).click()
  await expect(biology).toContainText("No new updates")
  await expect(biology.locator(UPDATE_DOT)).toHaveCount(0)
})

test("leaves the card of a course alone that is downloaded from its own page", async ({
  extension,
  moodle,
}) => {
  let release!: () => void
  const waitFor = new Promise<void>((resolve) => {
    release = resolve
  })
  moodle.override(FIELD_GUIDE_FILE, { waitFor, body: "late", contentType: "application/pdf" })
  const dashboard = await extension.openMoodlePage(DASHBOARD)
  const coursePage = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  const coursePopup = await extension.openPopup(coursePage)
  await coursePopup.waitForScan()
  await coursePopup.downloadButton.click()
  await expect.poll(() => moodle.requestsTo(FIELD_GUIDE_FILE).length).toBeGreaterThan(0)

  // The student switches to the dashboard while the files are saved
  await coursePopup.page.close()
  const dashboardPopup = await extension.openPopup(dashboard)
  await dashboardPopup.waitForCourses()
  const biology = dashboardPopup.courseCard("Marine Biology 101")
  release()
  await expect
    .poll(async () => (await extension.messages("DOWNLOAD_PROGRESS")).at(-1)?.isDone)
    .toBe(true)
  await dashboardPopup.page.waitForTimeout(TIME_TO_SHOW_PROGRESS_MS)

  // The end is told to the page of the course, so the card could not follow the download
  await expect(biology.getByRole("progressbar")).toHaveCount(0)
  await expect(biology.getByRole("button").first()).toBeVisible()
})

test("downloads a single course from its card", async ({ extension }) => {
  const page = await extension.openMoodlePage(DASHBOARD)
  const popup = await extension.openPopup(page)
  await popup.waitForCourses()

  await popup.courseCard("Statistics Basics").getByRole("button").first().click()

  await extension.expectDownloads([
    "Statistics Basics/Dataset description.xlsx",
    "Statistics Basics/Formula sheet.pdf",
  ])
})

test("respects the maximum number of courses to scan", async ({ extension, moodle }) => {
  await extension.setOptions({ maxCoursesOnDashboardPage: 2 })
  const page = await extension.openMoodlePage(DASHBOARD)
  const popup = await extension.openPopup(page)

  expect(await popup.waitForCourses()).toEqual(["Marine Biology 101", "Statistics Basics"])
  expect(moodle.requestsTo("/course/view.php?id=103")).toEqual([])
})

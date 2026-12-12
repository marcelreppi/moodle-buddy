import { expect, test } from "../support/fixtures"
import { MOODLE_ORIGIN } from "../support/site"

const DASHBOARD = "/my/"
const courseLink = (id: number) => `${MOODLE_ORIGIN}/course/view.php?id=${id}`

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
  expect(moodle.requestsTo("/course/view.php?id=101")).toHaveLength(1)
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
    const page = await extension.openMoodlePage(DASHBOARD)
    const popup = await extension.openPopup(page)
    await popup.waitForCourses()
    await popup.page.close()
    await page.close()

    // Then "Exercise sheet 3" is added to Statistics Basics
    moodle.override("/course/view.php?id=102", { file: "course-102.update.html" })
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

  test("downloads all courses with one click", async ({ extension }) => {
    const page = await extension.openMoodlePage(DASHBOARD)
    const popup = await extension.openPopup(page)
    await popup.waitForCourses()

    await popup.page.getByRole("button", { name: "Download all" }).click()

    await extension.expectDownloads([
      "Marine Biology 101/Course syllabus.pdf",
      "Marine Biology 101/Lecture 1 slides.pdf",
      "Marine Biology 101/Lecture 2 slides.pdf",
      "Marine Biology 101/Plankton diagram.png",
      "Marine Biology 101/Reading pack.zip",
      "Marine Biology 101/Tide table.pdf",
      "Marine Biology 101/field-guide.pdf",
      "Marine Biology 101/reef-dive.mp4",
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

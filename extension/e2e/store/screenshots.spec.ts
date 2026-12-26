import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { expect, test } from "../support/fixtures"
import type { Page } from "@playwright/test"
import type { PopupPage } from "../support/popup"

const LISTING = path.resolve(__dirname, "../../../store-listing")
const CHROME_SIZE = { width: 1280, height: 800 }
const COURSE = "/course/view.php?id=101"
const DASHBOARD = "/my/"

async function capture(popup: PopupPage, name: string) {
  const { page } = popup
  await page.mouse.move(0, 0)
  await expect(page.locator("footer")).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const image = await page.locator("#app").screenshot({ animations: "disabled" })
  const frame = await page.context().newPage()
  await frame.setViewportSize(CHROME_SIZE)
  await frame.setContent(`<body style="margin:0;height:100vh;display:grid;place-items:center">
    <img style="max-height:96vh;max-width:100%" src="data:image/png;base64,${image.toString("base64")}">
  </body>`)
  await frame.locator("img").evaluate((img: HTMLImageElement) => img.decode())
  const wide = await frame.screenshot({ scale: "css" })
  await frame.close()
  for (const [store, data] of Object.entries({ chrome: wide, firefox: image })) {
    const directory = path.join(LISTING, store, "screenshots")
    await mkdir(directory, { recursive: true })
    await writeFile(path.join(directory, name + ".png"), data)
  }
}

async function demoCoursePages(dashboard: Page) {
  return dashboard.evaluate(async (url) => {
    const response = await fetch(url)
    const course = new DOMParser().parseFromString(await response.text(), "text/html")
    function removeActivity(name: string) {
      const row = course.querySelector(`[data-activityname="${name}"]`)?.closest("li")
      if (!row) throw new Error(`Missing course activity: ${name}`)
      row.remove()
    }
    removeActivity("Before the first excursion")
    removeActivity("A short dive over the house reef")
    const updated = course.documentElement.outerHTML
    removeActivity("Lecture 2 slides")
    return { initial: course.documentElement.outerHTML, updated }
  }, COURSE)
}

test("capture the four store views", async ({ extension, moodle }) => {
  const dashboard = await extension.openMoodlePage(DASHBOARD)
  const demoCourse = await demoCoursePages(dashboard)
  moodle.override(COURSE, { body: demoCourse.initial })
  const initial = await extension.openPopup(dashboard)
  await initial.waitForCourses()
  await initial.page.close()
  moodle.override(COURSE, { body: demoCourse.updated })
  await extension.reload(dashboard)
  await dashboard.locator('[data-course-id="103"]').evaluate((card) => card.remove())

  const overview = await extension.openPopup(dashboard)
  expect(await overview.waitForCourses()).toEqual(["Marine Biology 101", "Statistics Basics"])
  const card = overview.courseCard("Marine Biology 101")
  await expect(card).toContainText("1 new resource")
  await card.getByText("Show details").click()
  await expect(card).toContainText("Lecture 2 slides")
  await capture(overview, "01-dashboard")
  await overview.page.close()

  const course = await extension.openMoodlePage(COURSE)
  const popup = await extension.openPopup(course)
  expect(await popup.waitForScan()).toBe(6)
  await expect(popup.onlyNewCheckbox).toBeVisible()
  await popup.onlyNewCheckbox.uncheck()
  await capture(popup, "02-course")
  await popup.page.getByText("Mark as seen").click()
  await expect(popup.onlyNewCheckbox).toBeHidden()
  await popup.openDetailedSelection()
  await popup.page.locator("label.category", { hasText: "All" }).getByRole("checkbox").uncheck()
  await popup.selectResource("Lecture 1 slides")
  await popup.selectResource("Lecture 2 slides")
  await expect(popup.page.locator("label.resource input:checked")).toHaveCount(2)
  await expect(popup.page.getByText("Reading pack")).toBeInViewport({ ratio: 1 })
  await capture(popup, "03-selection")
  await popup.page.close()

  const profile = await extension.openMoodlePage("/user/profile.php?id=7")
  const unsupported = await extension.openPopup(profile)
  await expect(unsupported.unsupportedView).toBeVisible()
  await expect(unsupported.page.getByText("Go to my Moodle")).toBeVisible()
  await capture(unsupported, "04-unsupported")
})

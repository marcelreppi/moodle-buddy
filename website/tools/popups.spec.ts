// This spec is run from extension/e2e/tests by capture.mjs.
import { test, expect } from "../support/fixtures"

test.use({ deviceScaleFactor: 2 })

test("capture the extension on the synthetic Moodle", async ({ extension, moodle }) => {
  const overview = await extension.openMoodlePage("/my/")
  const first = await extension.openPopup(overview)
  await first.waitForCourses()
  await first.page.close()
  moodle.override("/course/view.php?id=102", { file: "course-102.update.html" })

  await overview.close()
  const dashboard = await extension.openPopup(await extension.openMoodlePage("/my/"))
  await dashboard.waitForCourses()
  await expect(dashboard.page.getByText("Download new resources")).toBeVisible()
  await dashboard.page
    .locator("body")
    .screenshot({ path: process.env.CAPTURE_DIR + "/dashboard.png" })
  await dashboard.page.close()

  const course = await extension.openMoodlePage("/course/view.php?id=101")
  const popup = await extension.openPopup(course)
  expect(await popup.waitForScan()).toBe(8)
  await popup.page.locator("body").screenshot({ path: process.env.CAPTURE_DIR + "/course.png" })
})

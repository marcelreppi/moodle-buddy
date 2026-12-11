import { expect, test } from "../support/fixtures"

test("announces updates found by the background scan on any page", async ({
  extension,
  moodle,
}) => {
  // The dashboard tells the extension which courses to watch
  const dashboard = await extension.openMoodlePage("/my/")
  const dashboardPopup = await extension.openPopup(dashboard)
  await dashboardPopup.waitForCourses()
  await dashboardPopup.page.close()
  await dashboard.close()

  // A file is added to one course and the next background scan is due
  moodle.override("/course/view.php?id=102", { file: "course-102.update.html" })
  await extension.setStorage({ lastBackgroundScanMillis: 0 })

  // Loading any page triggers the scan: the service worker fetches the courses and has them
  // parsed by the content script of the active tab
  const page = await extension.openMoodlePage("/user/profile.php?id=7")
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
  const dashboard = await extension.openMoodlePage("/my/")
  const dashboardPopup = await extension.openPopup(dashboard)
  await dashboardPopup.waitForCourses()
  await dashboardPopup.page.close()
  await dashboard.close()
  const courseRequests = moodle.requestsTo("/course/view.php").length

  await extension.setOptions({ enableBackgroundScanning: false })
  await extension.setStorage({ lastBackgroundScanMillis: 0 })
  const page = await extension.openMoodlePage("/user/profile.php?id=7")
  await page.bringToFront()
  await page.waitForTimeout(1500)

  expect(moodle.requestsTo("/course/view.php")).toHaveLength(courseRequests)
  expect((await extension.storage()).lastBackgroundScanMillis).toBe(0)
})

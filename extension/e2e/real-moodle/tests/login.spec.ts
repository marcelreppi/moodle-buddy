import { expect, test } from "../support/realMoodle"

const PROFILE_PATH = "/user/profile.php"
const TIME_FOR_A_SCAN_MS = 3000

test("leads to the page the student wanted after a login while a scan is due", async ({
  student,
  extension,
  realMoodle,
}) => {
  const course = `${realMoodle.origin}/course/view.php?id=${realMoodle.manifest.courses.topics.id}`
  await extension.setStorage({ overviewCourseLinks: [course], lastBackgroundScanMillis: 0 })
  await student.loseSession()

  const page = await extension.context.newPage()
  await page.goto(`${realMoodle.origin}${PROFILE_PATH}`, { waitUntil: "networkidle" })
  await expect(page.locator("#password")).toBeVisible()
  await page.waitForTimeout(TIME_FOR_A_SCAN_MS)

  const { username, password } = realMoodle.users.student
  await page.locator("#username").fill(username)
  await page.locator("#password").fill(password)
  await page.locator("#loginbtn").click()
  await page.waitForURL((url) => !url.pathname.startsWith("/login/"))
  expect(new URL(page.url()).pathname).toBe(PROFILE_PATH)
})

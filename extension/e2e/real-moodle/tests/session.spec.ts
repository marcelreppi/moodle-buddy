import { downloadReport } from "../support/downloads"
import { expect, test } from "../support/realMoodle"
import { filesOfInlineFolders, seededPage } from "../support/seeded"

test("saves nothing and tells why when the session has ended before the download", async ({
  student,
  extension,
  realMoodle,
  moodle,
}) => {
  const seeded = seededPage(realMoodle, "topics")
  const inlineFolders = seeded.folders.filter((folder) => folder.isInline)

  const page = await student.openCourse("topics")
  const popup = await extension.openPopup(page)
  const resourceCount = await popup.waitForScan()
  // The popup lists the files of a folder shown on the course page, which are saved as one ZIP file
  const downloadCount = resourceCount - filesOfInlineFolders(seeded).length + inlineFolders.length

  // The course page stays open while Moodle forgets the student, as after a long break.
  // From now on Moodle answers every request for a file with its login page. Files behind an
  // activity are looked at before their download starts. Files that the course page links
  // directly go to the browser unseen and are thrown away when they turn out to be a page.
  await student.loseSession()
  await popup.download()

  const report = await downloadReport(moodle)
  expect(extension.downloadedFiles(), "login pages saved as files").toEqual([])
  expect(report.fileCount).toBe(0)
  expect(report.errorCount).toBe(downloadCount)
  await expect(popup.loginRequiredHint).toBeVisible()
  const alert = popup.page.locator("section").filter({ has: popup.loginRequiredHint })
  await alert.locator("summary").click()
  await expect(alert.locator("details li")).toHaveCount(downloadCount)
  for (const folder of inlineFolders) {
    await expect(alert.locator("details li", { hasText: `${folder.name}.zip` })).toHaveCount(1)
  }
  await expect(alert.getByText(/reload the page/)).toBeVisible()
})

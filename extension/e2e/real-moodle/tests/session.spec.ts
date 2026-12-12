import { downloadReport } from "../support/downloads"
import { expect, test } from "../support/realMoodle"

test("saves nothing when the session has ended before the download", async ({
  student,
  extension,
  moodle,
}) => {
  // Known bug, found by this test: files behind an activity are refused as they should be,
  // because the extension looks at Moodle's answer before it starts their download. Files
  // that the course page links directly (files in texts, the archive of a folder shown on
  // the page) go to the browser unseen, which then saves the login page in their place.
  test.fail()

  const page = await student.openCourse("topics")
  const popup = await extension.openPopup(page)
  const resourceCount = await popup.waitForScan()

  // The course page stays open while Moodle forgets the student, as after a long break.
  // From now on Moodle answers every request for a file with its login page.
  await student.loseSession()
  await popup.download()

  const report = await downloadReport(moodle)
  expect(extension.downloadedFiles(), "login pages saved as files").toEqual([])
  expect(report.fileCount).toBe(0)
  expect(report.errorCount).toBe(resourceCount)
})

import { expectedModuleFiles } from "../../../test/moodle-matrix/seed"
import { expectSaved, type ExpectedDownloads } from "../support/downloads"
import { test } from "../support/realMoodle"
import { courseFolder, seededBytes } from "../support/seeded"

test("saves the attachments and the own submission of an assignment", async ({
  student,
  extension,
  realMoodle,
}) => {
  const { manifest } = realMoodle
  const files = expectedModuleFiles(manifest, "topics", "assign", [
    "introAttachments",
    "submission",
  ])
  const expected: ExpectedDownloads = {}
  for (const file of files) {
    expected[`${courseFolder("topics")}/${file.name}`] = seededBytes(file.name)
  }

  const page = await student.open(
    `/mod/assign/view.php?id=${manifest.courses.topics.modules["assign"].cmid}`
  )
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await popup.download()

  await expectSaved(extension, expected)
})

test("saves the files that are linked in the text of a page activity", async ({
  student,
  extension,
  realMoodle,
}) => {
  const { manifest } = realMoodle
  const files = expectedModuleFiles(manifest, "topics", "page", ["files"])
  const expected: ExpectedDownloads = {}
  for (const file of files) {
    expected[`${courseFolder("topics")}/${file.name}`] = seededBytes(file.name)
  }

  const page = await student.open(
    `/mod/page/view.php?id=${manifest.courses.topics.modules["page"].cmid}`
  )
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await popup.download()

  await expectSaved(extension, expected)
})

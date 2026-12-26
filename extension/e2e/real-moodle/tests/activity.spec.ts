import { expectedModuleFiles, seededModule } from "../../../test/moodle-matrix/seed"
import { expectSaved, type ExpectedDownloads } from "../support/downloads"
import { expect, test, type RealMoodle } from "../support/realMoodle"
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

const SECTION_FOLDERS = "CourseSectionFile"
const FOLDER_WITH_OWN_PAGE = "folder-page"

function folderOnDisk(manifest: RealMoodle["manifest"]): string {
  const folder = seededModule(manifest, "topics", FOLDER_WITH_OWN_PAGE)
  const section = manifest.courses.topics.sections.find(
    (candidate) => candidate.key === folder.module.sectionKey
  )
  if (!section) {
    throw new Error("The seeded folder has no section")
  }
  return [courseFolder("topics"), section.name, folder.def.name].join("/")
}

test("saves the files of a folder page into the section, the folder and the subfolders they are in", async ({
  student,
  extension,
  realMoodle,
}) => {
  const { manifest } = realMoodle
  const folder = seededModule(manifest, "topics", FOLDER_WITH_OWN_PAGE)
  const expected: ExpectedDownloads = {}
  for (const file of folder.def.files ?? []) {
    expected[`${folderOnDisk(manifest)}${file.path ?? "/"}${file.name}`] = seededBytes(file.name)
  }

  await extension.setOptions({ folderStructure: SECTION_FOLDERS, downloadFolderAsZip: false })
  const page = await student.open(`/mod/folder/view.php?id=${folder.module.cmid}`)
  const popup = await extension.openPopup(page)
  expect(await popup.waitForScan()).toBe(Object.keys(expected).length)
  await popup.download()

  await expectSaved(extension, expected)
})

test("saves a folder page as one ZIP file into its section", async ({
  student,
  extension,
  realMoodle,
}) => {
  const { manifest } = realMoodle
  const folder = seededModule(manifest, "topics", FOLDER_WITH_OWN_PAGE)
  const filesInArchive = (folder.def.files ?? []).map((file) =>
    `${file.path ?? "/"}${file.name}`.replace(/^\//, "")
  )

  await extension.setOptions({ folderStructure: SECTION_FOLDERS, downloadFolderAsZip: true })
  const page = await student.open(`/mod/folder/view.php?id=${folder.module.cmid}`)
  const popup = await extension.openPopup(page)
  expect(await popup.waitForScan()).toBe(filesInArchive.length)
  await popup.download()

  await expectSaved(extension, {
    [`${folderOnDisk(manifest)}.zip`]: { archiveOf: filesInArchive },
  })
})

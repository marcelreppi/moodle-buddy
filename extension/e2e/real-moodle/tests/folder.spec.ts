import type { Page } from "@playwright/test"

import { COMMANDS } from "../../../src/shared/constants"
import { seededModule } from "../../../test/moodle-matrix/seed"
import type { Extension } from "../../support/extension"
import type { PopupPage } from "../../support/popup"
import { expectSaved, type ExpectedDownloads } from "../support/downloads"
import { expect, test, type RealMoodle } from "../support/realMoodle"
import { courseFolder, seededBytes, seededPage, type SeededFolderFile } from "../support/seeded"

const COURSE = "topics"
const FOLDER_WITH_OWN_PAGE = "folder-page"
const FOLDER_ON_COURSE_PAGE = "folder-inline"
const FILE_WITH_OWN_PAGE = "file-pdf"
const FOLDER_DOWNLOAD_FORM = 'form[action$="/mod/folder/download_folder.php"]'

function seededFolder(moodle: RealMoodle, key: string) {
  const { def, module } = seededModule(moodle.manifest, COURSE, key)
  const files = seededPage(moodle, COURSE).filesOf(key)
  return {
    name: def.name ?? "",
    page: `/mod/folder/view.php?id=${module.cmid}`,
    files,
    filesInSubfolders: files.filter((file) => file.path !== "/"),
  }
}

function oneByOne(folderName: string, files: SeededFolderFile[]): ExpectedDownloads {
  return Object.fromEntries(
    files.map((file) => [
      `${courseFolder(COURSE)}/${folderName}${file.path}${file.name}`,
      seededBytes(file.name),
    ])
  )
}

async function selectFiles(popup: PopupPage, files: SeededFolderFile[]): Promise<void> {
  await popup.openDetailedSelection()
  for (const file of files) {
    await popup.selectResource(file.name)
  }
}

async function scanAgain(extension: Extension, page: Page): Promise<void> {
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  const id = await extension.getTabId(page)
  await popup.page.evaluate((message) => chrome.tabs.sendMessage(message.id, message.content), {
    id,
    content: { command: COMMANDS.MARK_AS_SEEN },
  })
  await popup.page.close()
}

/** Makes the extension forget one file, as if the teacher had added it after the last visit. */
async function forgetFile(extension: Extension, fileName: string): Promise<void> {
  const { courseData } = await extension.storage()
  const isOtherFile = (href: string) => !href.includes(`/${encodeURIComponent(fileName)}`)
  for (const pageData of Object.values(courseData)) {
    pageData.seenResources = pageData.seenResources.filter(isOtherFile)
    pageData.seenFileKeys = Object.fromEntries(
      Object.entries(pageData.seenFileKeys ?? {}).filter(([href]) => isOtherFile(href))
    )
  }
  await extension.setStorage({ courseData })
}

test("saves only the selected files of a folder page, although Moodle offers a ZIP file", async ({
  student,
  extension,
  realMoodle,
}) => {
  const folder = seededFolder(realMoodle, FOLDER_WITH_OWN_PAGE)

  const page = await student.open(folder.page)
  const popup = await extension.openPopup(page)
  expect(await popup.waitForScan()).toBe(folder.files.length)
  await selectFiles(popup, folder.filesInSubfolders)
  await popup.download()

  await expectSaved(extension, oneByOne(folder.name, folder.filesInSubfolders))
})

test("saves the files of a folder page one by one when Moodle offers no ZIP file", async ({
  student,
  extension,
  realMoodle,
}) => {
  const folder = seededFolder(realMoodle, FOLDER_WITH_OWN_PAGE)

  const page = await student.open(folder.page)
  await page
    .locator(FOLDER_DOWNLOAD_FORM)
    .first()
    .evaluate((form) => form.remove())
  await scanAgain(extension, page)
  const popup = await extension.openPopup(page)
  expect(await popup.waitForScan()).toBe(folder.files.length)
  await popup.download()

  await expectSaved(extension, oneByOne(folder.name, folder.files))
})

test("announces only the file that was added to a folder page since the last visit", async ({
  student,
  extension,
  realMoodle,
}) => {
  const folder = seededFolder(realMoodle, FOLDER_WITH_OWN_PAGE)
  const [addedFile] = folder.filesInSubfolders

  const page = await student.open(folder.page)
  await (await extension.openPopup(page)).waitForScan()
  await extension.reload(page)
  await (await extension.openPopup(page)).waitForScan()
  expect(await extension.badgeText(page)).toBe("")

  await forgetFile(extension, addedFile.name)
  await extension.reload(page)
  const popup = await extension.openPopup(page)
  const { resources } = await popup.scanResult()
  expect(resources.filter((r) => r.isNew).map((r) => r.name)).toEqual([addedFile.name])
  await expect.poll(() => extension.badgeText(page)).toBe("1")

  await popup.onlyNewCheckbox.check()
  await popup.download()
  await expectSaved(extension, oneByOne(folder.name, [addedFile]))
  await expect.poll(() => extension.badgeText(page)).toBe("")
})

test("saves some files of a folder on the course page together with another file", async ({
  student,
  extension,
  realMoodle,
}) => {
  const folder = seededFolder(realMoodle, FOLDER_ON_COURSE_PAGE)
  const otherFile = seededModule(realMoodle.manifest, COURSE, FILE_WITH_OWN_PAGE).def
  const otherFileName = otherFile.name ?? ""

  const page = await student.openCourse(COURSE)
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await selectFiles(popup, folder.filesInSubfolders)
  await popup.selectResource(otherFileName)
  await popup.download()

  await expectSaved(extension, {
    ...oneByOne(folder.name, folder.filesInSubfolders),
    [`${courseFolder(COURSE)}/${otherFileName}.pdf`]: seededBytes(otherFile.file ?? ""),
  })
})

test("lists a folder on the course page once and saves it as one ZIP file", async ({
  student,
  extension,
  realMoodle,
}) => {
  const folder = seededFolder(realMoodle, FOLDER_ON_COURSE_PAGE)

  const page = await student.openCourse(COURSE)
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await popup.openDetailedSelection()
  const listedNames = [...(await popup.listedFiles()), ...(await popup.listedFolders())].map(
    (resource) => resource.name
  )
  expect(listedNames).not.toContain(folder.name)
  for (const file of folder.files) {
    expect(listedNames.filter((name) => name === file.name)).toHaveLength(1)
    await popup.selectResource(file.name)
  }
  await popup.download()

  await expectSaved(extension, {
    [`${courseFolder(COURSE)}/${folder.name}.zip`]: {
      archiveOf: folder.files.map((file) => `${file.path}${file.name}`.slice(1)),
    },
  })
})

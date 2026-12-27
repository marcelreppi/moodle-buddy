import type { FileType } from "../../../src/shared/fileTypes"
import { downloadReport, expectSaved, type ExpectedDownloads } from "../support/downloads"
import { expect, test } from "../support/realMoodle"
import { savedFile, seededPage, type SeededPage } from "../support/seeded"

const COURSE = "topics"
const VERSION_WITH_ONE_ICON_FOR_ALL_FILES = "4.0"

test.beforeEach(({ realMoodle }) => {
  test.skip(
    realMoodle.version === VERSION_WITH_ONE_ICON_FOR_ALL_FILES,
    "Moodle 4.0 does not show the type of a file"
  )
})

const sorted = (values: string[]) => [...values].sort()

/** Everything the seed put on the course page that is a file, linked files included. */
function seededFiles(seeded: SeededPage) {
  return [...seeded.files, ...seeded.urls, ...seeded.embedded]
}

function namesOfTypes(seeded: SeededPage, fileTypes: FileType[]): string[] {
  const filesOfTypes = seededFiles(seeded).filter(
    ({ fileType }) => fileType !== undefined && fileTypes.includes(fileType)
  )
  return sorted(filesOfTypes.map((file) => file.name))
}

test("finds the files of a type by the icons Moodle shows, whatever they are called", async ({
  student,
  extension,
  realMoodle,
}) => {
  const seeded = seededPage(realMoodle, COURSE)
  const page = await student.openCourse(COURSE)
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await popup.openDetailedSelection()
  const listedNames = async () => sorted((await popup.listedFiles()).map((file) => file.name))

  const typesBySearch: Record<string, FileType[]> = {
    "type:pdf": ["PDF"],
    "TYPE:Word": ["DOCUMENT"],
    "type:csv": ["SPREADSHEET"],
    "type:archive": ["ARCHIVE"],
    "type:image": ["IMAGE"],
    "type:video,audio": ["VIDEO", "AUDIO"],
  }
  for (const [search, fileTypes] of Object.entries(typesBySearch)) {
    const expectedNames = namesOfTypes(seeded, fileTypes)
    expect(expectedNames, `seeded files for ${search}`).not.toEqual([])

    await popup.searchField.fill(search)
    await expect.poll(listedNames, { message: search }).toEqual(expectedNames)
    expect(await popup.listedFolders(), search).toEqual([])
  }

  await popup.searchField.fill("type:pdf übung")
  await expect.poll(listedNames).toEqual(['Übung 1: Lösungen & "Notizen" (final)'])

  await popup.searchField.fill("type:presentation")
  await expect.poll(listedNames).toEqual([])

  await popup.searchField.fill("")
  await expect.poll(listedNames).toEqual(sorted(seededFiles(seeded).map((file) => file.name)))
})

test("saves exactly the files that a search lists when All is ticked", async ({
  student,
  extension,
  realMoodle,
  moodle,
}) => {
  const seeded = seededPage(realMoodle, COURSE)
  const spreadsheetsAndArchives = seeded.files.filter(
    ({ fileType }) => fileType === "SPREADSHEET" || fileType === "ARCHIVE"
  )
  expect(spreadsheetsAndArchives).toHaveLength(2)
  const expected: ExpectedDownloads = Object.fromEntries(
    spreadsheetsAndArchives.map((file) => savedFile(seeded, COURSE, file))
  )

  const page = await student.openCourse(COURSE)
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await popup.openDetailedSelection()
  await popup.searchField.fill("type:spreadsheet,archive")
  await popup.selectAllListedResources()

  // The files that the search had hidden stay unselected when they are listed again
  await popup.searchField.fill("")
  for (const file of seeded.files) {
    const isExpected = spreadsheetsAndArchives.includes(file)
    expect(await popup.isResourceSelected(file.name), file.name).toBe(isExpected)
  }
  await popup.download()

  await expectSaved(extension, expected)
  const report = await downloadReport(moodle)
  expect(report.fileCount).toBe(Object.keys(expected).length)
  expect(report.errorCount).toBe(0)
})

test("saves a file that was ticked before a search together with the listed ones", async ({
  student,
  extension,
  realMoodle,
}) => {
  const seeded = seededPage(realMoodle, COURSE)
  const tickedFile = seeded.files.find((file) => file.key === "file-zip")!
  const foundFile = seeded.files.find((file) => file.key === "file-image")!

  const page = await student.openCourse(COURSE)
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await popup.openDetailedSelection()
  await popup.selectResource(tickedFile.name)
  await popup.searchField.fill("type:image")
  await popup.selectAllListedResources()
  await popup.download()

  await expectSaved(
    extension,
    Object.fromEntries([tickedFile, foundFile].map((file) => savedFile(seeded, COURSE, file)))
  )
})

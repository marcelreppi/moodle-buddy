import path from "node:path"

import type { Resource } from "../../../src/types"
import { downloadReport, expectSaved, type ExpectedDownloads } from "../support/downloads"
import { expect, test } from "../support/realMoodle"
import { courseFolder, onDisk, seededBytes, seededPage } from "../support/seeded"

const withoutQuery = (href: string) => href.split("?")[0]
const sorted = (values: string[]) => [...values].sort()

test("lists what Moodle shows the student on the course page", async ({
  student,
  extension,
  realMoodle,
}) => {
  const seeded = seededPage(realMoodle, "topics")

  const page = await student.openCourse("topics")
  const popup = await extension.openPopup(page)
  const scan = await popup.scanResult()

  const found = (type: Resource["type"]) =>
    sorted(scan.resources.filter((r) => r.type === type).map((r) => `${r.name} -> ${r.href}`))
  const seededAs = (items: Array<{ name: string; href: string }>) =>
    sorted(items.map((item) => `${item.name} -> ${item.href}`))

  expect(found("file")).toEqual(seededAs(seeded.files))
  // A folder that is shown on the course page is not listed itself, its files are
  expect(found("folder")).toEqual(seededAs(seeded.folders.filter((folder) => !folder.isInline)))
  expect(found("url")).toEqual(seededAs(seeded.urls))

  // Files linked from texts and the files of a folder that is shown on the course page
  const linkedFiles = scan.resources.filter((r) => r.type === "pluginfile")
  expect(sorted(linkedFiles.map((r) => r.name))).toEqual(
    sorted(seeded.embedded.map((file) => file.name))
  )
  for (const file of seeded.embedded) {
    expect(linkedFiles.map((r) => withoutQuery(r.href))).toContain(file.href)
  }

  expect(sorted(scan.activities.map((a) => a.name))).toEqual(
    sorted(seeded.activities.map((a) => a.name))
  )

  // Nothing that Moodle keeps from the student
  const names = [...scan.resources, ...scan.activities].map((r) => r.name)
  for (const hidden of seeded.inaccessible) {
    expect(names).not.toContain(hidden.name)
  }
  expect(names).not.toContain("File in hidden section")
})

test("saves every file under the name of its activity, with the bytes that were uploaded", async ({
  student,
  extension,
  realMoodle,
  moodle,
}) => {
  const seeded = seededPage(realMoodle, "topics")
  const folder = courseFolder("topics")

  const expected: ExpectedDownloads = {}
  for (const file of seeded.files) {
    // The activity gives the name, the uploaded file the type. This includes files that Moodle
    // shows embedded in a page or in a pop-up instead of sending them.
    const upload = seeded.uploadOf(file.key)
    expected[`${folder}/${onDisk(file.name)}${path.extname(upload)}`] = seededBytes(upload)
  }
  // All files of a folder that is shown on the course page are saved as its ZIP file
  const namesOfInlineFolderFiles = new Set(
    seeded.folders
      .filter((seededFolder) => seededFolder.isInline)
      .flatMap((seededFolder) => seeded.filesOf(seededFolder.key).map((file) => file.name))
  )
  for (const file of seeded.embedded) {
    if (!namesOfInlineFolderFiles.has(file.name)) {
      expected[`${folder}/${file.name}`] = seededBytes(file.name)
    }
  }
  for (const seededFolder of seeded.folders) {
    const files = seeded.filesOf(seededFolder.key)
    expected[`${folder}/${seededFolder.name}.zip`] = {
      archiveOf: files.map((file) => `${file.path}${file.name}`.replace(/^\//, "")),
    }
  }

  const page = await student.openCourse("topics")
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await popup.download()

  await expectSaved(extension, expected)

  // The link activity points to a file on another website, which the test browser cannot
  // reach. It is the one file that fails, and it does not hold up the others.
  expect(seeded.urls).toHaveLength(1)
  const report = await downloadReport(moodle)
  expect(report.fileCount).toBe(Object.keys(expected).length)
  expect(report.errorCount).toBe(1)
  expect(report.interruptCount).toBe(0)
})

test("saves every file under the name it was uploaded with when Moodle's names are switched off", async ({
  student,
  extension,
  realMoodle,
}) => {
  await extension.setOptions({
    useMoodleFileName: false,
    // "No subfolders" on the options page
    folderStructure: "None",
    downloadFolderAsZip: false,
  })
  const seeded = seededPage(realMoodle, "topics")

  const expected: ExpectedDownloads = {}
  for (const file of seeded.files) {
    const upload = seeded.uploadOf(file.key)
    expected[onDisk(upload)] = seededBytes(upload)
  }
  for (const file of seeded.embedded) {
    expected[file.name] = seededBytes(file.name)
  }
  // The files of a folder are fetched one by one and end up in one directory
  for (const seededFolder of seeded.folders) {
    for (const file of seeded.filesOf(seededFolder.key)) {
      expected[`${seededFolder.name}/${file.name}`] = seededBytes(file.name)
    }
  }

  const page = await student.openCourse("topics")
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await popup.download()

  await expectSaved(extension, expected)
})

test("offers and saves only the files of one section on a section page", async ({
  student,
  extension,
  realMoodle,
}) => {
  const course = realMoodle.manifest.courses.paged
  const section = course.sections.find((s) => s.key === "files")!
  const folder = courseFolder("paged")

  const page = await student.open(`/course/view.php?id=${course.id}&section=${section.num}`)

  // Before Moodle 4.0 the general section stays on top of every section page
  const showsGeneral = (await page.locator("#section-0").count()) > 0
  const seeded = seededPage(realMoodle, "paged", showsGeneral ? ["general", "files"] : ["files"])

  const expected: ExpectedDownloads = {}
  for (const file of seeded.files) {
    const upload = seeded.uploadOf(file.key)
    expected[`${folder}/${onDisk(file.name)}${path.extname(upload)}`] = seededBytes(upload)
  }
  // All files of a folder that is shown on the course page are saved as its ZIP file
  const namesOfInlineFolderFiles = new Set(
    seeded.folders
      .filter((seededFolder) => seededFolder.isInline)
      .flatMap((seededFolder) => seeded.filesOf(seededFolder.key).map((file) => file.name))
  )
  for (const file of seeded.embedded) {
    if (!namesOfInlineFolderFiles.has(file.name)) {
      expected[`${folder}/${file.name}`] = seededBytes(file.name)
    }
  }

  const popup = await extension.openPopup(page)
  expect(await popup.waitForScan()).toBe(Object.keys(expected).length)
  await popup.download()

  await expectSaved(extension, expected)
})

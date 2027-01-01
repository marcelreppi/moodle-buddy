import fs from "node:fs"
import path from "node:path"

import { listFiles } from "../../support/extension"
import { createZip, dummyFileContent, EXTERNAL_HOST } from "../../support/fakeMoodle"
import { MOODLE_HOST } from "../../support/site"
import { expect, test } from "../support/fixtures"
import { MARINE_BIOLOGY_COURSE } from "../../support/moodleFixture"

const COURSE_FOLDER = "Marine Biology 101"
const FOLDER_ARCHIVE = "/mod/folder/download_folder.php?id=1005"

const moodleFile = (pathname: string) => Buffer.from(dummyFileContent(MOODLE_HOST, pathname))

const COURSE_FILES: Record<string, Buffer> = {
  "Course syllabus.pdf": moodleFile("/pluginfile.php/6002/mod_resource/content/1/syllabus.pdf"),
  "Lecture 1 slides.pdf": moodleFile("/pluginfile.php/6003/mod_resource/content/1/lecture-01.pdf"),
  "Lecture 2 slides.pdf": moodleFile("/pluginfile.php/6010/mod_resource/content/1/lecture-02.pdf"),
  "Plankton diagram.png": moodleFile(
    "/pluginfile.php/6004/mod_resource/content/2/plankton-diagram.png"
  ),
  "Reading pack.zip": createZip("README.txt", dummyFileContent(MOODLE_HOST, FOLDER_ARCHIVE)),
  "Tide table.pdf": Buffer.from(dummyFileContent(EXTERNAL_HOST, "/files/tide-table.pdf")),
  "field-guide.pdf": moodleFile("/pluginfile.php/6008/mod_label/intro/field-guide.pdf"),
  "reef-dive.mp4": moodleFile("/pluginfile.php/6014/mod_label/intro/reef-dive.mp4"),
}

test("scans a course and saves its files", async ({ extension, moodle }) => {
  await test.step("installation", async () => {
    await expect.poll(() => extension.storage()).toHaveProperty("options")
    await expect.poll(() => extension.hasOpenedInstallPage()).toBe(true)
  })

  const popup = await test.step("scan", async () => {
    const coursePopup = await extension.openPopupOn(MARINE_BIOLOGY_COURSE)
    await expect.poll(() => coursePopup.text()).toContain("8 resources available for download")
    return coursePopup
  })

  await test.step("download", async () => {
    await popup.clickButton("Download (8)")
    const expectedPaths = Object.keys(COURSE_FILES).map((name) => `${COURSE_FOLDER}/${name}`)
    await expect.poll(() => listFiles(extension.downloadsDir)).toEqual(expectedPaths.sort())
    for (const [name, content] of Object.entries(COURSE_FILES)) {
      const file = path.join(extension.downloadsDir, COURSE_FOLDER, name)
      await expect
        .poll(() => fs.readFileSync(file).equals(content), {
          message: `${name} holds the bytes that Moodle sent`,
        })
        .toBe(true)
    }
  })

  await test.step("usage data", async () => {
    expect(moodle.backendCalls).toEqual([])

    const consentPage = await extension.openConsentPage()
    await consentPage.clickButton("Send usage data")

    await expect.poll(() => moodle.trackedEvents()).toEqual(["allow-tracking"])
    expect(moodle.backendCalls).toHaveLength(1)
  })
})

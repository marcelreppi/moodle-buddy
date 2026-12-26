import { expect, test } from "../support/fixtures"
import { MOODLE_ORIGIN } from "../support/site"

const moodle = (path: string) => `${MOODLE_ORIGIN}${path}`

// Linked on the course page, offered by Moodle as a ZIP file, two files
const FOLDER = "/mod/folder/view.php?id=1005"
// The same folder with one more file ("chapter-2.pdf")
const FOLDER_UPDATE = "folder-1005.update.html"
// Not shown on the course page and not offered as a ZIP file. Files in subfolders, a file in the
// description and, as in the Classic theme, links to the previous and next activity.
const FOLDER_WITH_SUBFOLDERS = "/mod/folder/view.php?id=1008"
const FOLDER_WITH_SUBFOLDERS_FILE = "folder-1008.html"
const EMPTY_FOLDER = "/mod/folder/view.php?id=1009"

const COURSE = "/course/view.php?id=101"
const FOLDER_ARCHIVE = "/mod/folder/download_folder.php"
const READING_PACK_FILES = "/pluginfile.php/6005/mod_folder/content/0"
const FIELD_RECORDING_FILES = "/pluginfile.php/6008/mod_folder/content/3"

test.describe("folder page", () => {
  test("lists the files of the folder and saves them into a folder of its name", async ({
    extension,
    moodle: site,
  }) => {
    await extension.setOptions({ downloadFolderAsZip: false })
    const page = await extension.openMoodlePage(FOLDER)
    const popup = await extension.openPopup(page)

    expect(await popup.waitForScan()).toBe(2)
    await popup.openDetailedSelection()
    expect(await popup.listedFiles()).toEqual([
      {
        name: "chapter-1.pdf",
        href: moodle(`${READING_PACK_FILES}/chapter-1.pdf?forcedownload=1`),
      },
      {
        name: "Tidal zones overview.docx",
        href: moodle(`${READING_PACK_FILES}/Tidal%20zones%20overview.docx?forcedownload=1`),
      },
    ])
    expect(await popup.listedFolders()).toEqual([])
    expect(Object.keys((await extension.storage()).courseData)).toEqual([moodle(FOLDER)])

    await popup.page.getByText("Simple", { exact: true }).click()
    await popup.download()
    await extension.expectDownloads([
      "Marine Biology 101/Reading pack/Tidal zones overview.docx",
      "Marine Biology 101/Reading pack/chapter-1.pdf",
    ])
    expect(extension.readDownload("Marine Biology 101/Reading pack/chapter-1.pdf")).toContain(
      `${READING_PACK_FILES}/chapter-1.pdf`
    )
    expect(site.requestsTo(FOLDER_ARCHIVE)).toEqual([])
  })

  test("lists the files and saves all of them as the one ZIP file Moodle offers", async ({
    extension,
    moodle: site,
  }) => {
    await extension.setOptions({
      downloadFolderAsZip: true,
      folderStructure: "CourseSectionFile",
      prependSectionIndexToFolderName: true,
    })
    const page = await extension.openMoodlePage(FOLDER)
    const popup = await extension.openPopup(page)

    expect(await popup.waitForScan()).toBe(2)
    await popup.openDetailedSelection()
    expect((await popup.listedFiles()).map((file) => file.name)).toEqual([
      "chapter-1.pdf",
      "Tidal zones overview.docx",
    ])
    expect(await popup.listedFolders()).toEqual([])

    await popup.page.getByText("Simple", { exact: true }).click()
    await expect(popup.folderArchiveHint).toHaveText(
      "The 2 files of this folder are saved as one ZIP file."
    )
    await popup.download()
    await extension.expectDownloads(["Marine Biology 101/02_Week 1 Plankton/Reading pack.zip"])
    expect(site.requestsTo(FOLDER_ARCHIVE).length).toBeGreaterThan(0)
  })

  test("saves a single selected file on its own although Moodle offers a ZIP file", async ({
    extension,
    moodle: site,
  }) => {
    await extension.setOptions({ downloadFolderAsZip: true })
    const page = await extension.openMoodlePage(FOLDER)
    const popup = await extension.openPopup(page)

    await popup.waitForScan()
    await popup.openDetailedSelection()
    await popup.selectResource("chapter-1.pdf")

    await expect(popup.folderArchiveHint).toBeHidden()
    await popup.download()
    await extension.expectDownloads(["Marine Biology 101/Reading pack/chapter-1.pdf"])
    expect(site.requestsTo(FOLDER_ARCHIVE)).toEqual([])
  })

  test("does not announce the files as new after ZIP files are switched off", async ({
    extension,
  }) => {
    await extension.setOptions({ downloadFolderAsZip: true })
    const page = await extension.openMoodlePage(FOLDER)
    await (await extension.openPopup(page)).waitForScan()

    await extension.setOptions({ downloadFolderAsZip: false })
    await page.reload()
    const popup = await extension.openPopup(page)

    expect(await popup.waitForScan()).toBe(2)
    await expect(popup.onlyNewCheckbox).toBeHidden()
  })

  test("lists the files when Moodle does not offer the folder as a ZIP file", async ({
    extension,
  }) => {
    await extension.setOptions({ downloadFolderAsZip: true })
    const page = await extension.openMoodlePage(FOLDER_WITH_SUBFOLDERS)
    const popup = await extension.openPopup(page)

    expect(await popup.waitForScan()).toBeGreaterThan(1)
    await popup.openDetailedSelection()
    expect(await popup.listedFolders()).toEqual([])
  })

  test("saves the files into the section the course page lists the folder in", async ({
    extension,
    moodle: site,
  }) => {
    await extension.setOptions({
      downloadFolderAsZip: false,
      folderStructure: "CourseSectionFile",
      prependSectionIndexToFolderName: true,
    })
    const page = await extension.openMoodlePage(FOLDER)
    const popup = await extension.openPopup(page)
    expect(await popup.waitForScan()).toBe(2)

    const { resources } = await popup.scanResult()
    expect(resources.map((r) => [r.name, r.section, r.sectionIndex])).toEqual([
      ["chapter-1.pdf", "Week 1: Plankton", 2],
      ["Tidal zones overview.docx", "Week 1: Plankton", 2],
    ])
    expect(site.requestsTo(COURSE)).toHaveLength(1)

    await popup.download()
    await extension.expectDownloads([
      "Marine Biology 101/02_Week 1 Plankton/Reading pack/Tidal zones overview.docx",
      "Marine Biology 101/02_Week 1 Plankton/Reading pack/chapter-1.pdf",
    ])
  })

  test("recreates the subfolders and leaves the links to other activities alone", async ({
    extension,
    moodle: site,
  }) => {
    const page = await extension.openMoodlePage(FOLDER_WITH_SUBFOLDERS)
    const popup = await extension.openPopup(page)

    expect(await popup.waitForScan()).toBe(5)
    const { resources, activities } = await popup.scanResult()
    expect(resources.map((r) => [r.name, r.type, r.partOfFolder, r.subfolders])).toEqual([
      ["recording-guide.pdf", "pluginfile", "Field recordings", undefined],
      ["notes.txt", "pluginfile", "Field recordings", ["Station A", "Night dive"]],
      ["hydrophone-log.csv", "pluginfile", "Field recordings", ["Station A"]],
      ["hydrophone-log.csv", "pluginfile", "Field recordings", ["Station B"]],
      ["survey-plan.pdf", "pluginfile", "Field recordings", undefined],
    ])
    expect(activities).toEqual([])

    await popup.download()
    await extension.expectDownloads([
      "Marine Biology 101/Field recordings/Station A/Night dive/notes.txt",
      "Marine Biology 101/Field recordings/Station A/hydrophone-log.csv",
      "Marine Biology 101/Field recordings/Station B/hydrophone-log.csv",
      "Marine Biology 101/Field recordings/recording-guide.pdf",
      "Marine Biology 101/Field recordings/survey-plan.pdf",
    ])
    // Two files of the same name in different subfolders are both kept
    expect(
      extension.readDownload("Marine Biology 101/Field recordings/Station A/hydrophone-log.csv")
    ).toContain(`${FIELD_RECORDING_FILES}/Station%20A/hydrophone-log.csv`)
    expect(
      extension.readDownload("Marine Biology 101/Field recordings/Station B/hydrophone-log.csv")
    ).toContain(`${FIELD_RECORDING_FILES}/Station%20B/hydrophone-log.csv`)
    // Neither the file nor the folder next to this one in the course was fetched
    expect(site.requestsTo("/mod/resource/view.php")).toEqual([])
    expect(site.requestsTo(FOLDER)).toEqual([])
  })

  test("tracks same-named files separately in each subfolder", async ({ extension, moodle }) => {
    const page = await extension.openMoodlePage(FOLDER_WITH_SUBFOLDERS)
    const first = await extension.openPopup(page)
    await first.waitForScan()
    await first.page.close()

    const original = `${FIELD_RECORDING_FILES}/Station%20A/hydrophone-log.csv`
    const replacement = original.replace("/content/3/", "/content/4/")
    const body = (await page.content()).replace(original, replacement)
    moodle.override(FOLDER_WITH_SUBFOLDERS, { body })
    await extension.reload(page)

    const popup = await extension.openPopup(page)
    const { resources } = await popup.scanResult()
    expect(resources.filter((file) => file.isUpdated)).toEqual([
      expect.objectContaining({ name: "hydrophone-log.csv", subfolders: ["Station A"] }),
    ])
    expect(resources.filter((file) => file.isNew)).toEqual([])
  })

  test("keeps the subfolders when files are saved without course folders", async ({
    extension,
  }) => {
    await extension.setOptions({
      // "No subfolders" on the options page
      folderStructure: "None",
    })
    const page = await extension.openMoodlePage(FOLDER_WITH_SUBFOLDERS)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    await popup.selectResource("notes.txt")
    await popup.download()
    await extension.expectDownloads(["Field recordings/Station A/Night dive/notes.txt"])
  })

  test("has nothing to download in an empty folder", async ({ extension }) => {
    const page = await extension.openMoodlePage(EMPTY_FOLDER)
    const popup = await extension.openPopup(page)

    expect(await popup.waitForScan()).toBe(0)
    await expect(popup.unsupportedView).toBeHidden()
    await expect(popup.errorView).toBeHidden()
    await expect(popup.downloadButton).toBeDisabled()
    const { resources, activities } = await popup.scanResult()
    expect([...resources, ...activities]).toEqual([])
  })

  test("announces a file that was added to the folder since the last visit", async ({
    extension,
    moodle: site,
  }) => {
    await extension.setOptions({ downloadFolderAsZip: false })
    const page = await extension.openMoodlePage(FOLDER)
    await expect.poll(() => extension.messages("SCAN_RESULT")).toHaveLength(1)
    expect(await extension.badgeText(page)).toBe("")

    site.override(FOLDER, { file: FOLDER_UPDATE })
    await extension.reload(page)
    await expect.poll(() => extension.badgeText(page)).toBe("1")

    const popup = await extension.openPopup(page)
    expect(await popup.waitForScan()).toBe(3)
    const { resources } = await popup.scanResult()
    expect(resources.filter((r) => r.isNew).map((r) => r.name)).toEqual(["chapter-2.pdf"])

    await popup.onlyNewCheckbox.check()
    await popup.download()
    await extension.expectDownloads(["Marine Biology 101/Reading pack/chapter-2.pdf"])
    await expect.poll(() => extension.badgeText(page)).toBe("")
  })

  test("is not read from the login page Moodle shows instead of the folder", async ({
    extension,
    moodle: site,
  }) => {
    site.loggedOut = true
    const page = await extension.openMoodlePage(FOLDER)
    expect(page.url()).toBe(`${MOODLE_ORIGIN}/login/index.php`)
    const popup = await extension.openPopup(page)

    await expect(popup.unsupportedView).toBeVisible()
    await expect(popup.errorView).toBeHidden()
    expect((await extension.storage()).courseData).toEqual({})
  })
})

test.describe("folder on the course page", () => {
  test("recreates the subfolders when the folder is saved file by file", async ({
    extension,
    moodle: site,
  }) => {
    site.override(FOLDER, { file: FOLDER_WITH_SUBFOLDERS_FILE })
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    await popup.selectResource("Reading pack")
    await popup.download()
    await extension.expectDownloads([
      "Marine Biology 101/Reading pack/Station A/Night dive/notes.txt",
      "Marine Biology 101/Reading pack/Station A/hydrophone-log.csv",
      "Marine Biology 101/Reading pack/Station B/hydrophone-log.csv",
      "Marine Biology 101/Reading pack/recording-guide.pdf",
      "Marine Biology 101/Reading pack/survey-plan.pdf",
    ])
  })
})

import { expect, test } from "../support/fixtures"
import { MOODLE_ORIGIN } from "../support/site"

const moodle = (path: string) => `${MOODLE_ORIGIN}${path}`

test.describe("course page", () => {
  const COURSE = "/course/view.php?id=101"

  test("lists exactly the files, folders and activities of the course", async ({ extension }) => {
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)

    expect(await popup.waitForScan()).toBe(8)
    await expect(popup.filesCheckbox).toBeChecked()
    await expect(popup.page.getByText("7 file(s) (PDF, etc.)")).toBeVisible()
    await expect(popup.foldersCheckbox).toBeChecked()
    await expect(popup.page.getByText("1 folder(s)")).toBeVisible()
    await expect(popup.downloadButton).toBeEnabled()
    // A first visit only records what is there
    await expect(popup.page.getByText("Since last visit")).toBeHidden()

    await popup.openDetailedSelection()
    expect(await popup.listedFiles()).toEqual([
      { name: "Course syllabus", href: moodle("/mod/resource/view.php?id=1002") },
      { name: "Lecture 1 slides", href: moodle("/mod/resource/view.php?id=1003") },
      { name: "Plankton diagram", href: moodle("/mod/resource/view.php?id=1004") },
      { name: "Tide table", href: moodle("/mod/url/view.php?id=1007") },
      { name: "Lecture 2 slides", href: moodle("/mod/resource/view.php?id=1010") },
      {
        name: "field-guide.pdf",
        href: moodle("/pluginfile.php/6008/mod_label/intro/field-guide.pdf"),
      },
      { name: "reef-dive.mp4", href: moodle("/pluginfile.php/6014/mod_label/intro/reef-dive.mp4") },
    ])
    expect(await popup.listedFolders()).toEqual([
      { name: "Reading pack", href: moodle("/mod/folder/view.php?id=1005") },
    ])

    // The popup only shows activities when they are new, so read them from the scan result
    const { resources, activities } = await popup.scanResult()
    expect(activities.map((a) => [a.name, a.activityType, a.section, a.href])).toEqual([
      ["Announcements", "forum", "General", moodle("/mod/forum/view.php?id=1001")],
      ["Essay: Food webs", "assign", "Week 1: Plankton", moodle("/mod/assign/view.php?id=1006")],
      ["Reef quiz", "quiz", "Week 2: Coral reefs", moodle("/mod/quiz/view.php?id=1012")],
      ["Field trip info", "page", "Week 2: Coral reefs", moodle("/mod/page/view.php?id=1013")],
    ])
    expect(resources.map((r) => [r.name, r.type, r.section, r.sectionIndex])).toEqual([
      ["Course syllabus", "file", "General", 1],
      ["Lecture 1 slides", "file", "Week 1: Plankton", 2],
      ["Plankton diagram", "file", "Week 1: Plankton", 2],
      ["Reading pack", "folder", "Week 1: Plankton", 2],
      ["Tide table", "url", "Week 1: Plankton", 2],
      ["Lecture 2 slides", "file", "Week 2: Coral reefs", 3],
      ["field-guide.pdf", "pluginfile", "Week 1: Plankton", 2],
      ["reef-dive.mp4", "pluginfile", "Week 2: Coral reefs", 3],
    ])
    expect(resources.every((r) => !r.isNew && !r.isUpdated)).toBe(true)
  })

  test("remembers the scanned course in the extension storage", async ({ extension }) => {
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    const { courseData, options } = await extension.storage()
    expect(Object.keys(courseData)).toEqual([moodle(COURSE)])
    expect(courseData[moodle(COURSE)].seenResources).toHaveLength(8)
    expect(courseData[moodle(COURSE)].seenActivities).toHaveLength(4)
    expect(courseData[moodle(COURSE)].newResources).toEqual([])
    expect(courseData[moodle(COURSE)].newActivities).toEqual([])
    // Visiting a Moodle page teaches the extension where the user's Moodle lives
    expect(options.defaultMoodleURL).toBe(moodle("/my"))
    expect(await extension.badgeText(page)).toBe("")
  })

  test("shows the selected resources in the detail overlay", async ({ extension }) => {
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.foldersCheckbox.uncheck()
    await popup.page.getByRole("button", { name: "Show details on selected resources" }).click()

    const overlay = popup.page.locator(".shadow-custom")
    await expect(overlay.getByText("Files", { exact: true })).toBeVisible()
    await expect(overlay.getByText("Lecture 2 slides")).toBeVisible()
    await expect(overlay.getByText("Folders", { exact: true })).toBeHidden()
    await expect(overlay.getByText("Reading pack")).toBeHidden()
  })

  test("filters the detailed selection with the search field", async ({ extension }) => {
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    await popup.page.getByPlaceholder("Search...").fill("lecture")

    expect((await popup.listedFiles()).map((f) => f.name)).toEqual([
      "Lecture 1 slides",
      "Lecture 2 slides",
    ])
    expect(await popup.listedFolders()).toEqual([])
  })

  test("offers nothing to download in a course without files", async ({ extension }) => {
    const page = await extension.openMoodlePage("/course/view.php?id=103")
    const popup = await extension.openPopup(page)

    expect(await popup.waitForScan()).toBe(0)
    await expect(popup.filesCheckbox).toBeDisabled()
    await expect(popup.foldersCheckbox).toBeDisabled()
    await expect(popup.downloadButton).toBeDisabled()
    expect((await popup.scanResult()).activities.map((a) => a.name)).toEqual(["News"])
  })
})

test.describe("section page", () => {
  const SECTION = "/course/section.php?id=5101"

  test("lists the resources of that section only", async ({ extension }) => {
    const page = await extension.openMoodlePage(SECTION)
    const popup = await extension.openPopup(page)

    expect(await popup.waitForScan()).toBe(5)
    await popup.openDetailedSelection()
    expect((await popup.listedFiles()).map((f) => f.name)).toEqual([
      "Lecture 1 slides",
      "Plankton diagram",
      "Tide table",
      "field-guide.pdf",
    ])
    expect((await popup.listedFolders()).map((f) => f.name)).toEqual(["Reading pack"])
    expect((await popup.scanResult()).activities.map((a) => a.name)).toEqual(["Essay: Food webs"])
  })

  test("is tracked separately from the course and saves into the course folder", async ({
    extension,
  }) => {
    const page = await extension.openMoodlePage(SECTION)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    expect(Object.keys((await extension.storage()).courseData)).toEqual([moodle(SECTION)])

    await popup.foldersCheckbox.uncheck()
    await popup.download()
    await extension.expectDownloads([
      "Marine Biology 101/Lecture 1 slides.pdf",
      "Marine Biology 101/Plankton diagram.png",
      "Marine Biology 101/Tide table.pdf",
      "Marine Biology 101/field-guide.pdf",
    ])
  })
})

test.describe("activity page", () => {
  const ASSIGNMENT = "/mod/assign/view.php?id=1006"

  test("lists and downloads the files of an assignment", async ({ extension }) => {
    const page = await extension.openMoodlePage(ASSIGNMENT)
    const popup = await extension.openPopup(page)

    expect(await popup.waitForScan()).toBe(2)
    await popup.openDetailedSelection()
    expect(await popup.listedFiles()).toEqual([
      {
        name: "marking-rubric.pdf",
        href: moodle("/pluginfile.php/6006/mod_assign/intro/marking-rubric.pdf"),
      },
      {
        name: "essay-guidelines.pdf",
        href: moodle(
          "/pluginfile.php/6006/mod_assign/introattachment/0/essay-guidelines.pdf?forcedownload=1"
        ),
      },
    ])
    expect(await popup.listedFolders()).toEqual([])
    expect(Object.keys((await extension.storage()).courseData)).toEqual([moodle(ASSIGNMENT)])

    await popup.page.getByText("Simple", { exact: true }).click()
    await popup.download()
    // The course name comes from the breadcrumb of the activity page
    await extension.expectDownloads([
      "Marine Biology 101/essay-guidelines.pdf",
      "Marine Biology 101/marking-rubric.pdf",
    ])
  })
})

test.describe("folder shown inline on the course page", () => {
  const COURSE = "/course/view.php?id=104"

  test("is downloaded as one ZIP file", async ({ extension }) => {
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.openDetailedSelection()
    expect(await popup.listedFolders()).toEqual([
      { name: "Lab data", href: moodle("/mod/folder/download_folder.php?id=1042") },
    ])

    await popup.selectResource("Lab data")
    await popup.download()
    await extension.expectDownloads(["Oceanography Lab/Lab data.zip"])
    expect(extension.readDownload("Oceanography Lab/Lab data.zip").startsWith("PK")).toBe(true)
  })

  test("is downloaded file by file when ZIP downloads are switched off", async ({ extension }) => {
    await extension.setOptions({ downloadFolderAsZip: false })
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)

    expect(await popup.waitForScan()).toBe(3)
    await popup.openDetailedSelection()
    expect((await popup.listedFiles()).map((f) => f.name)).toEqual([
      "Lab safety rules",
      "transect-a.csv",
      "transect-b.csv",
    ])
    expect(await popup.listedFolders()).toEqual([])

    await popup.page.getByText("Simple", { exact: true }).click()
    await popup.download()
    await extension.expectDownloads([
      "Oceanography Lab/Lab data/transect-a.csv",
      "Oceanography Lab/Lab data/transect-b.csv",
      "Oceanography Lab/Lab safety rules.pdf",
    ])
  })

  test("does not list the files of the folder a second time", async ({ extension }) => {
    // BUG: with ZIP downloads enabled (the default) the folder is offered as "Lab data.zip", and
    // the scan for loose pluginfile.php links then picks up the two files inside the folder
    // again. The popup counts 4 resources instead of 2 and "Download" saves the two CSV files
    // next to the ZIP that already contains them.
    test.fail()

    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    expect((await popup.listedFolders()).map((f) => f.name)).toEqual(["Lab data"])
    expect((await popup.listedFiles()).map((f) => f.name)).toEqual(["Lab safety rules"])
  })
})

test.describe("URL activities", () => {
  const COURSE = "/course/view.php?id=105"

  test("offers a link to a file as a download", async ({ extension }) => {
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    await popup.selectResource("Reading list")
    await popup.download()
    await extension.expectDownloads(["Useful Links/Reading list.pdf"])
    expect(extension.readDownload("Useful Links/Reading list.pdf")).toContain(
      "source: http://external.test/files/reading-list.pdf"
    )
  })

  test("does not offer a link to a website as a download", async ({ extension }) => {
    // BUG: only links to files are meant to be downloadable. The check looks for a link icon
    // named "icon", which is what Moodle 3 used. Since Moodle 4 the icon of a link to a website
    // is ".../url/<revision>/monologo?filtericon=1", so every link counts as a file. Downloading
    // "Marine research institute" saves the HTML of the website as
    // "Marine research institute.undefined".
    test.fail()

    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    expect((await popup.listedFiles()).map((f) => f.name)).toEqual(["Reading list"])
  })
})

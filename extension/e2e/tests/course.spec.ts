import { expect, test } from "../support/fixtures"
import { moodleUrl } from "../support/site"
import { MARINE_BIOLOGY_COURSE } from "../support/moodleFixture"

test.describe("course page", () => {
  test("lists exactly the files, folders and activities of the course", async ({ extension }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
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
      { name: "Course syllabus", href: moodleUrl("/mod/resource/view.php?id=1002") },
      { name: "Lecture 1 slides", href: moodleUrl("/mod/resource/view.php?id=1003") },
      { name: "Plankton diagram", href: moodleUrl("/mod/resource/view.php?id=1004") },
      { name: "Tide table", href: moodleUrl("/mod/url/view.php?id=1007") },
      { name: "Lecture 2 slides", href: moodleUrl("/mod/resource/view.php?id=1010") },
      {
        name: "field-guide.pdf",
        href: moodleUrl("/pluginfile.php/6008/mod_label/intro/field-guide.pdf"),
      },
      {
        name: "reef-dive.mp4",
        href: moodleUrl("/pluginfile.php/6014/mod_label/intro/reef-dive.mp4"),
      },
    ])
    expect(await popup.listedFolders()).toEqual([
      { name: "Reading pack", href: moodleUrl("/mod/folder/view.php?id=1005") },
    ])

    // The popup only shows activities when they are new, so read them from the scan result
    const { resources, activities } = await popup.scanResult()
    expect(activities.map((a) => [a.name, a.activityType, a.section, a.href])).toEqual([
      ["Announcements", "forum", "General", moodleUrl("/mod/forum/view.php?id=1001")],
      ["Essay: Food webs", "assign", "Week 1: Plankton", moodleUrl("/mod/assign/view.php?id=1006")],
      ["Reef quiz", "quiz", "Week 2: Coral reefs", moodleUrl("/mod/quiz/view.php?id=1012")],
      ["Field trip info", "page", "Week 2: Coral reefs", moodleUrl("/mod/page/view.php?id=1013")],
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
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    const { courseData, options } = await extension.storage()
    expect(Object.keys(courseData)).toEqual([moodleUrl(MARINE_BIOLOGY_COURSE)])
    expect(courseData[moodleUrl(MARINE_BIOLOGY_COURSE)].seenResources).toHaveLength(8)
    expect(courseData[moodleUrl(MARINE_BIOLOGY_COURSE)].seenActivities).toHaveLength(4)
    expect(courseData[moodleUrl(MARINE_BIOLOGY_COURSE)].newResources).toEqual([])
    expect(courseData[moodleUrl(MARINE_BIOLOGY_COURSE)].newActivities).toEqual([])
    // Visiting a Moodle page teaches the extension where the user's Moodle lives
    expect(options.defaultMoodleURL).toBe(moodleUrl("/my"))
    expect(await extension.badgeText(page)).toBe("")
  })

  test("shows the selected resources in the detail overlay", async ({ extension }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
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
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    await popup.searchField.fill("lecture")

    expect((await popup.listedFiles()).map((f) => f.name)).toEqual([
      "Lecture 1 slides",
      "Lecture 2 slides",
    ])
    expect(await popup.listedFolders()).toEqual([])
  })

  test("selects only the listed files with All after a search", async ({ extension }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    await popup.searchField.fill("lecture")
    await popup.selectAllListedResources()
    await popup.download()

    await extension.expectDownloads([
      "Marine Biology 101/Lecture 1 slides.pdf",
      "Marine Biology 101/Lecture 2 slides.pdf",
    ])
  })

  test("selects a file although the mouse moves a little during the click", async ({
    extension,
  }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    await popup.clickResourceWithUnsteadyHand("Tide table")

    expect(await popup.isResourceSelected("Tide table")).toBe(true)
  })

  test("selects the files that the pressed mouse is dragged over", async ({ extension }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    await popup.dragOverResources("Course syllabus", "Plankton diagram")
    await popup.download()

    await extension.expectDownloads([
      "Marine Biology 101/Course syllabus.pdf",
      "Marine Biology 101/Lecture 1 slides.pdf",
      "Marine Biology 101/Plankton diagram.png",
    ])
  })

  test("selects no file when the search text is marked with the mouse", async ({ extension }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()
    await popup.clickResourceWithUnsteadyHand("Tide table")
    await popup.searchField.fill("syllabus|diagram|table")

    await popup.markSearchTextUntil("Plankton diagram")

    expect(await popup.isResourceSelected("Course syllabus")).toBe(false)
    expect(await popup.isResourceSelected("Plankton diagram")).toBe(false)
    expect(await popup.isResourceSelected("Tide table")).toBe(true)
  })

  test("stores the file type that Moodle shows as an icon with every file", async ({
    extension,
  }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)

    const { resources } = await popup.scanResult()

    expect(resources.map((r) => [r.name, r.fileType])).toEqual([
      ["Course syllabus", "PDF"],
      ["Lecture 1 slides", "PDF"],
      ["Plankton diagram", "IMAGE"],
      ["Reading pack", undefined],
      ["Tide table", "PDF"],
      ["Lecture 2 slides", "PDF"],
      ["field-guide.pdf", "PDF"],
      ["reef-dive.mp4", "VIDEO"],
    ])
  })

  test("shows the type of every listed file and folder as an icon", async ({ extension }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    expect(await popup.listedResourceTypes()).toEqual([
      ["Course syllabus", "PDF - search with type:pdf"],
      ["Lecture 1 slides", "PDF - search with type:pdf"],
      ["Plankton diagram", "Image - search with type:image"],
      ["Tide table", "PDF - search with type:pdf"],
      ["Lecture 2 slides", "PDF - search with type:pdf"],
      ["field-guide.pdf", "PDF - search with type:pdf"],
      ["reef-dive.mp4", "Video - search with type:video"],
      ["Reading pack", "Folder"],
    ])
  })

  test("finds files by their type although their names have no extension", async ({
    extension,
  }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()
    const namesOfListedFiles = async () => (await popup.listedFiles()).map((f) => f.name)
    const pdfFiles = [
      "Course syllabus",
      "Lecture 1 slides",
      "Tide table",
      "Lecture 2 slides",
      "field-guide.pdf",
    ]

    await popup.searchField.fill("type:pdf")
    await expect.poll(namesOfListedFiles).toEqual(pdfFiles)
    expect(await popup.listedFolders()).toEqual([])

    await popup.searchField.fill("TYPE:.PDF")
    await expect.poll(namesOfListedFiles).toEqual(pdfFiles)

    await popup.searchField.fill("type:image")
    await expect.poll(namesOfListedFiles).toEqual(["Plankton diagram"])

    await popup.searchField.fill("type:png")
    await expect.poll(namesOfListedFiles).toEqual(["Plankton diagram"])

    await popup.searchField.fill("type:image,video")
    await expect.poll(namesOfListedFiles).toEqual(["Plankton diagram", "reef-dive.mp4"])

    await popup.searchField.fill("type:pdf lecture")
    await expect.poll(namesOfListedFiles).toEqual(["Lecture 1 slides", "Lecture 2 slides"])

    await popup.searchField.fill("type:xlsx")
    await expect.poll(namesOfListedFiles).toEqual([])
  })

  test("searches only the names without the prefix type:", async ({ extension }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()
    const namesOfListedFiles = async () => (await popup.listedFiles()).map((f) => f.name)

    await popup.searchField.fill("pdf")
    await expect.poll(namesOfListedFiles).toEqual(["field-guide.pdf"])

    await popup.searchField.fill("image")
    await expect.poll(namesOfListedFiles).toEqual([])
  })

  test("shows an empty state and clears the search in detailed selection", async ({
    extension,
  }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    const statusRegion = popup.page.getByRole("status")
    await expect(popup.clearSearchButton).toBeHidden()

    await popup.searchField.fill("nonexistent")
    await expect(popup.clearSearchButton).toBeVisible()
    await expect(statusRegion).toContainText("No matching files")
    await expect(statusRegion).not.toContainText("Unknown file type")

    await popup.searchField.fill("type:pdf,xyz")
    expect(await popup.listedFiles()).toHaveLength(5)
    await expect(statusRegion).not.toContainText("Unknown file type")

    await popup.searchField.fill("type:xyz")
    await expect(statusRegion).toContainText("No files match this search.")
    await expect(statusRegion).toContainText("Unknown file type - click ? to see supported types.")

    await popup.clearSearchButton.click()
    await expect(popup.searchField).toHaveValue("")
    await expect(popup.searchField).toBeFocused()
    await expect(popup.clearSearchButton).toBeHidden()
    await expect(statusRegion).not.toContainText("No files match this search.")
    expect(await popup.listedFiles()).toHaveLength(7)
    expect(await popup.listedFolders()).toHaveLength(1)
  })

  test("explains the search by type on the guide page", async ({ extension }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    const [guidePage] = await Promise.all([
      extension.context.waitForEvent("page"),
      popup.page.getByRole("button", { name: "How to search by file type" }).click(),
    ])

    await expect(guidePage).toHaveURL(extension.url("pages/guide/guide.html#search"))
    await expect(
      guidePage.getByRole("heading", { name: "Search by name or file type" })
    ).toBeInViewport()
    const spreadsheetRow = guidePage.getByRole("row", { name: "Spreadsheet" })
    await expect(spreadsheetRow).toContainText("type:spreadsheet")
    await expect(spreadsheetRow).toContainText("excel, xls, xlsx")
  })

  test("downloads the files found by type under their own names", async ({ extension }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    await popup.searchField.fill("type:image")
    await popup.selectResource("Plankton diagram")
    await popup.download()

    await extension.expectDownloads(["Marine Biology 101/Plankton diagram.png"])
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

    expect(Object.keys((await extension.storage()).courseData)).toEqual([moodleUrl(SECTION)])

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
        href: moodleUrl("/pluginfile.php/6006/mod_assign/intro/marking-rubric.pdf"),
      },
      {
        name: "essay-guidelines.pdf",
        href: moodleUrl(
          "/pluginfile.php/6006/mod_assign/introattachment/0/essay-guidelines.pdf?forcedownload=1"
        ),
      },
    ])
    expect(await popup.listedFolders()).toEqual([])
    expect(Object.keys((await extension.storage()).courseData)).toEqual([moodleUrl(ASSIGNMENT)])

    await popup.page.getByText("Simple", { exact: true }).click()
    await popup.download()
    // The course name comes from the breadcrumb of the activity page
    await extension.expectDownloads([
      "Marine Biology 101/essay-guidelines.pdf",
      "Marine Biology 101/marking-rubric.pdf",
    ])
  })

  test("saves the files into the section the course page lists the assignment in", async ({
    extension,
    moodle,
  }) => {
    await extension.setOptions({
      folderStructure: "CourseSectionFile",
      prependSectionIndexToFolderName: true,
    })
    const page = await extension.openMoodlePage(ASSIGNMENT)
    const popup = await extension.openPopup(page)
    expect(await popup.waitForScan()).toBe(2)

    const { resources } = await popup.scanResult()
    expect(resources.map((r) => [r.name, r.section, r.sectionIndex])).toEqual([
      ["marking-rubric.pdf", "Week 1: Plankton", 2],
      ["essay-guidelines.pdf", "Week 1: Plankton", 2],
    ])
    expect(moodle.requestsTo(MARINE_BIOLOGY_COURSE)).toHaveLength(1)
    expect(Object.keys((await extension.storage()).courseData)).toEqual([moodleUrl(ASSIGNMENT)])

    await popup.download()
    await extension.expectDownloads([
      "Marine Biology 101/02_Week 1 Plankton/essay-guidelines.pdf",
      "Marine Biology 101/02_Week 1 Plankton/marking-rubric.pdf",
    ])

    const scansBefore = (await extension.messages("SCAN_RESULT")).length
    await extension.reload(page)
    await expect
      .poll(async () => (await extension.messages("SCAN_RESULT")).length)
      .toBeGreaterThan(scansBefore)
    expect(moodle.requestsTo(MARINE_BIOLOGY_COURSE)).toHaveLength(1)
  })

  test("saves the files without a known section when the course page cannot be read", async ({
    extension,
    moodle,
  }) => {
    moodle.override(MARINE_BIOLOGY_COURSE, { status: 500 })
    await extension.setOptions({
      folderStructure: "CourseSectionFile",
      prependSectionIndexToFolderName: true,
    })
    const page = await extension.openMoodlePage(ASSIGNMENT)
    const popup = await extension.openPopup(page)
    expect(await popup.waitForScan()).toBe(2)

    const { resources } = await popup.scanResult()
    expect(resources.map((r) => [r.name, r.section, r.sectionIndex])).toEqual([
      ["marking-rubric.pdf", "", 1],
      ["essay-guidelines.pdf", "", 1],
    ])
    expect(
      Object.keys(await extension.storage()).filter((key) => key.startsWith("courseContext:"))
    ).toEqual([])

    await popup.download()
    await extension.expectDownloads([
      "Marine Biology 101/01_Unknown Section/essay-guidelines.pdf",
      "Marine Biology 101/01_Unknown Section/marking-rubric.pdf",
    ])
  })
})

test.describe("folder shown inline on the course page", () => {
  const COURSE = "/course/view.php?id=104"
  const FOLDER_ARCHIVE = "/mod/folder/download_folder.php"

  test("is downloaded as one ZIP file when all its files are selected", async ({
    extension,
    moodle,
  }) => {
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.openDetailedSelection()
    expect(await popup.listedFolders()).toEqual([])

    await popup.selectResource("transect-a.csv")
    await popup.selectResource("transect-b.csv")
    await popup.download()
    await extension.expectDownloads(["Oceanography Lab/Lab data.zip"])
    expect(extension.readDownload("Oceanography Lab/Lab data.zip").startsWith("PK")).toBe(true)
    expect(moodle.requestsTo(FOLDER_ARCHIVE).length).toBeGreaterThan(0)
  })

  test("saves a single selected file of the folder on its own", async ({ extension, moodle }) => {
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.openDetailedSelection()
    await popup.selectResource("transect-a.csv")
    await popup.download()
    await extension.expectDownloads(["Oceanography Lab/Lab data/transect-a.csv"])
    expect(moodle.requestsTo(FOLDER_ARCHIVE)).toEqual([])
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

  test("lists the files of the folder once and saves all of them as its ZIP file", async ({
    extension,
  }) => {
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)
    expect(await popup.waitForScan()).toBe(3)
    await popup.openDetailedSelection()

    expect(await popup.listedFolders()).toEqual([])
    expect((await popup.listedFiles()).map((f) => f.name)).toEqual([
      "Lab safety rules",
      "transect-a.csv",
      "transect-b.csv",
    ])

    await popup.page.getByText("Simple", { exact: true }).click()
    await popup.download()
    await extension.expectDownloads([
      "Oceanography Lab/Lab data.zip",
      "Oceanography Lab/Lab safety rules.pdf",
    ])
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
    // Only a link with a file type icon is a file. "Marine research institute" has the icon of
    // a link activity (".../url/<revision>/monologo?filtericon=1") and is not offered.
    const page = await extension.openMoodlePage(COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    expect((await popup.listedFiles()).map((f) => f.name)).toEqual(["Reading list"])
  })
})

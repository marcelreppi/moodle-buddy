import { expect, test } from "../support/fixtures"
import { MOODLE_ORIGIN } from "../support/site"
import {
  MARINE_BIOLOGY_COURSE,
  MARINE_BIOLOGY_DOWNLOADS,
  STATISTICS_COURSE,
} from "../support/moodleFixture"

test.describe("download all", () => {
  test("saves every file of the course into a folder named after the course", async ({
    extension,
    moodle,
  }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.download()
    await expect(popup.page.locator("summary")).toHaveCount(0)

    await extension.expectDownloads(MARINE_BIOLOGY_DOWNLOADS)

    // Every dummy file names the URL it came from: check that names and contents belong together
    const source = (file: string) => extension.readDownload(`Marine Biology 101/${file}`)
    expect(source("Course syllabus.pdf")).toContain(
      "source: http://moodle.test/pluginfile.php/6002/mod_resource/content/1/syllabus.pdf"
    )
    expect(source("Lecture 2 slides.pdf")).toContain("/mod_resource/content/1/lecture-02.pdf")
    // A file that Moodle shows embedded in a page instead of redirecting to it
    expect(source("Plankton diagram.png")).toContain(
      "source: http://moodle.test/pluginfile.php/6004/mod_resource/content/2/plankton-diagram.png"
    )
    // A URL activity that links to a file on another website
    expect(source("Tide table.pdf")).toContain("source: http://external.test/files/tide-table.pdf")
    expect(source("field-guide.pdf")).toContain("/mod_label/intro/field-guide.pdf")
    expect(source("Reading pack.zip").startsWith("PK")).toBe(true)
    expect(moodle.requestsTo("/mod/folder/download_folder.php?id=1005")).toHaveLength(1)

    await expect.poll(async () => (await extension.storage()).totalDownloadedFiles).toBe(8)
  })

  test("sorts files into section folders inside a Moodle folder", async ({ extension }) => {
    await extension.setOptions({
      folderStructure: "CourseSectionFile",
      saveToMoodleFolder: true,
      prependSectionIndexToFolderName: true,
    })
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.download()

    await extension.expectDownloads([
      "Moodle/Marine Biology 101/01_General/Course syllabus.pdf",
      "Moodle/Marine Biology 101/02_Week 1 Plankton/Lecture 1 slides.pdf",
      "Moodle/Marine Biology 101/02_Week 1 Plankton/Plankton diagram.png",
      "Moodle/Marine Biology 101/02_Week 1 Plankton/Reading pack.zip",
      "Moodle/Marine Biology 101/02_Week 1 Plankton/Tide table.pdf",
      "Moodle/Marine Biology 101/02_Week 1 Plankton/field-guide.pdf",
      "Moodle/Marine Biology 101/03_Week 2 Coral reefs/Lecture 2 slides.pdf",
      "Moodle/Marine Biology 101/03_Week 2 Coral reefs/reef-dive.mp4",
    ])
  })

  test("keeps the original file names, without subfolders and with folders unpacked", async ({
    extension,
    moodle,
  }) => {
    await extension.setOptions({
      useMoodleFileName: false,
      // "No subfolders" on the options page
      folderStructure: "None",
      downloadFolderAsZip: false,
    })
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.download()

    await extension.expectDownloads([
      "Reading pack/Tidal zones overview.docx",
      "Reading pack/chapter-1.pdf",
      "field-guide.pdf",
      "lecture-01.pdf",
      "lecture-02.pdf",
      "plankton-diagram.png",
      "reef-dive.mp4",
      "syllabus.pdf",
      "tide-table.pdf",
    ])
    expect(extension.readDownload("Reading pack/Tidal zones overview.docx")).toContain(
      "/pluginfile.php/6005/mod_folder/content/0/Tidal%20zones%20overview.docx"
    )
    expect(moodle.requestsTo("/mod/folder/download_folder.php")).toEqual([])
  })
})

test.describe("download a selection", () => {
  test("saves only the resources ticked on the detailed tab", async ({ extension }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()
    await expect(popup.downloadButton).toBeDisabled()

    await popup.selectResource("Lecture 2 slides")
    await popup.selectResource("field-guide.pdf")
    await popup.download()

    await extension.expectDownloads([
      "Marine Biology 101/Lecture 2 slides.pdf",
      "Marine Biology 101/field-guide.pdf",
    ])
  })

  test("saves the file of a Moodle page that has another link on the same line", async ({
    extension,
    moodle,
  }) => {
    // Themes that minify their HTML send the whole page as a single line
    const fileUrl = `${MOODLE_ORIGIN}/pluginfile.php/6003/mod_resource/content/1/lecture-01.pdf`
    const minifiedPage =
      `<html><body id="page-mod-resource-view"><div id="region-main">` +
      `<a class="btn" href="${MOODLE_ORIGIN}/course/view.php?id=101">Back to the course</a>` +
      `<object type="application/pdf"><param name="src" value="${fileUrl}"></object>` +
      `</div></body></html>`
    moodle.override("/mod/resource/view.php?id=1003", { body: minifiedPage })
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    await popup.selectResource("Lecture 1 slides")
    await popup.download()

    await extension.expectDownloads(["Marine Biology 101/Lecture 1 slides.pdf"])
    expect(extension.readDownload("Marine Biology 101/Lecture 1 slides.pdf")).toContain(
      `source: ${fileUrl}`
    )
  })

  test("saves only files when folders are unticked on the simple tab", async ({ extension }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.foldersCheckbox.uncheck()
    await popup.download()

    await extension.expectDownloads([
      "Marine Biology 101/Course syllabus.pdf",
      "Marine Biology 101/Lecture 1 slides.pdf",
      "Marine Biology 101/Lecture 2 slides.pdf",
      "Marine Biology 101/Plankton diagram.png",
      "Marine Biology 101/Tide table.pdf",
      "Marine Biology 101/field-guide.pdf",
      "Marine Biology 101/reef-dive.mp4",
    ])
  })

  test("applies the file name options chosen in the popup", async ({ extension }) => {
    await extension.setOptions({ showDownloadOptions: true })
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.page.getByLabel("Prepend course name to each file name").check()
    await popup.page.getByLabel(/Prepend section index to each file name/).check()
    await popup.page.getByLabel(/Prepend file index to each file name/).check()
    await popup.openDetailedSelection()
    await popup.selectResource("Lecture 1 slides")
    await popup.selectResource("Reading pack")
    await popup.download()

    // <course>_<section index>_<file index>_<name>
    await extension.expectDownloads([
      "Marine Biology 101/Marine Biology 101_02_002_Lecture 1 slides.pdf",
      "Marine Biology 101/Marine Biology 101_02_004_Reading pack.zip",
    ])
  })
})

test.describe("download problems", () => {
  test("groups failures during a download and clears them on the next attempt", async ({
    extension,
    moodle,
  }) => {
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    let release!: () => void
    const waitFor = new Promise<void>((resolve) => {
      release = resolve
    })
    moodle.override("/mod/resource/view.php?id=1002", { status: 403, waitFor })
    moodle.override("/mod/resource/view.php?id=1003", { status: 404 })
    moodle.override("/mod/resource/view.php?id=1010", { status: 404 })
    const summary = popup.page.locator("summary")
    try {
      await popup.downloadButton.click()
      await expect(summary).toContainText("2 files couldn't be downloaded")
      await summary.click()
      await expect(popup.page.getByText("The file could not be found.")).toHaveCount(1)
      await expect(popup.page.locator("details li")).toHaveCount(2)
      // The progress counts the failed files, the alert explains them
      await expect(popup.page.getByText("5 of 8 downloaded · 2 failed")).toBeVisible()
      await expect(popup.page.getByText(/Error/)).toHaveCount(0)
      const bar = await popup.page.locator("progress").boundingBox()
      const alert = await popup.page.locator("section", { has: summary }).boundingBox()
      expect(alert?.x).toBe(bar?.x)
      expect(alert?.width).toBe(bar?.width)
    } finally {
      release()
    }
    await expect(popup.downloadButton).toBeVisible()
    await expect(summary).toContainText("3 files couldn't be downloaded")
    await expect(popup.page.getByText("The server denied access.")).toBeVisible()

    await popup.openDetailedSelection()
    await popup.selectResource("Reading pack")
    await popup.download()
    await expect(summary).toHaveCount(0)
  })

  test("shows only the download of its own course while another one is still running", async ({
    extension,
    moodle,
  }) => {
    const releases: Array<() => void> = []
    const holdAndFail = (path: string) => {
      const waitFor = new Promise<void>((resolve) => releases.push(resolve))
      moodle.override(path, { status: 404, waitFor })
    }
    holdAndFail("/mod/resource/view.php?id=1002")
    holdAndFail("/mod/resource/view.php?id=1021")
    holdAndFail("/mod/resource/view.php?id=1022")
    const [failOtherCourse, ...failOwnFiles] = releases

    const otherPage = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const otherPopup = await extension.openPopup(otherPage)
    await otherPopup.waitForScan()
    await otherPopup.openDetailedSelection()
    await otherPopup.selectResource("Course syllabus")
    await otherPopup.downloadButton.click()
    await expect.poll(() => moodle.requestsTo("/mod/resource/view.php?id=1002")).toHaveLength(1)
    // The browser closes a popup as soon as the student clicks anywhere else
    await otherPopup.page.close()

    const page = await extension.openMoodlePage(STATISTICS_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.downloadButton.click()
    await expect(popup.page.getByText("0 of 2 downloaded")).toBeVisible()

    failOtherCourse()
    await expect
      .poll(async () => (await extension.messages("DOWNLOAD_PROGRESS")).filter((m) => m.isDone))
      .toHaveLength(1)
    await expect(popup.page.getByText("0 of 2 downloaded")).toBeVisible()
    await expect(popup.page.locator("summary")).toHaveCount(0)

    // A tab that is loading in the background reports its scan to the open popup, too
    const scanResults = async () => (await extension.messages("SCAN_RESULT")).length
    const scansBefore = await scanResults()
    await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    await expect.poll(scanResults).toBeGreaterThan(scansBefore)
    await expect(popup.page.getByLabel("2 file(s)")).toBeVisible()

    failOwnFiles.forEach((failOwnFile) => failOwnFile())
    await expect(popup.page.locator("summary")).toContainText("2 files couldn't be downloaded")
  })

  test("a file that Moodle no longer has does not hold up the other files", async ({
    extension,
    moodle,
  }) => {
    moodle.override("/pluginfile.php/6010/mod_resource/content/1/lecture-02.pdf", { status: 404 })
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.download()

    await extension.expectDownloads([
      "Marine Biology 101/Course syllabus.pdf",
      "Marine Biology 101/Lecture 1 slides.pdf",
      "Marine Biology 101/Plankton diagram.png",
      "Marine Biology 101/Reading pack.zip",
      "Marine Biology 101/Tide table.pdf",
      "Marine Biology 101/field-guide.pdf",
      "Marine Biology 101/reef-dive.mp4",
    ])
    // A missing file is no reason to send the student to the login page
    await expect(popup.downloadButton).toBeVisible()
    await expect(popup.loginRequiredHint).toBeHidden()
    const summary = popup.page.locator("summary")
    await expect(summary).toContainText("1 file couldn't be downloaded")
    await summary.click()
    await expect(popup.page.getByText("The file could not be found.")).toBeVisible()
    await expect(popup.page.locator("details li")).toHaveText("Lecture 2 slides")
  })

  test("the last of many files is waited for and reported when it fails", async ({
    extension,
    moodle,
  }) => {
    const never = new Promise<void>(() => {})
    moodle.override("/mod/resource/view.php?id=1002", { status: 404, waitFor: never })
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.downloadButton.click()
    const courseLink = page.url()
    await expect(popup.page.getByText("7 of 8 downloaded")).toBeVisible()

    await extension.reportDownloadProgress({ courseLink, total: 250, completed: 249 })
    await expect(popup.page.getByText("249 of 250 downloaded")).toBeVisible()

    await extension.reportDownloadProgress({
      courseLink,
      total: 249,
      completed: 249,
      errors: 1,
      isDone: true,
      failure: { name: "Recording of the lecture", reason: "NETWORK" },
    })
    await expect(popup.page.getByText("Done! 249 of 250 downloaded · 1 failed")).toBeVisible()
    await expect(popup.page.locator("summary")).toContainText("1 file couldn't be downloaded")
  })

  test("the login page is not kept in place of a file when the session has ended", async ({
    extension,
    moodle,
  }) => {
    // Files that a text links directly go to the browser without a look at Moodle's answer.
    // Without a session Moodle redirects such a request to its login page, which the browser
    // would save under the name of the file.
    moodle.override("/pluginfile.php/6008/mod_label/intro/field-guide.pdf", {
      redirect: `${MOODLE_ORIGIN}/login/index.php`,
    })
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.download()

    await extension.expectDownloads([
      "Marine Biology 101/Course syllabus.pdf",
      "Marine Biology 101/Lecture 1 slides.pdf",
      "Marine Biology 101/Lecture 2 slides.pdf",
      "Marine Biology 101/Plankton diagram.png",
      "Marine Biology 101/Reading pack.zip",
      "Marine Biology 101/Tide table.pdf",
      "Marine Biology 101/reef-dive.mp4",
    ])
    await expect
      .poll(() => moodle.backendCalls.find((call) => call.path === "/download")?.payload)
      .toMatchObject({ fileCount: 7, errorCount: 1 })
    // The progress disappears a moment after the download, the reason for the missing file stays
    await expect(popup.downloadButton).toBeVisible()
    await expect(popup.loginRequiredHint).toBeVisible()
    const alert = popup.page.locator("section").filter({ has: popup.loginRequiredHint })
    await expect(alert.getByText(/reload the page/)).toBeVisible()
    await expect(alert.locator("details li")).toBeHidden()
    await alert.locator("summary").click()
    await expect(alert.locator("details li")).toHaveText("field-guide.pdf")
    await alert.locator("summary").click()
    await expect(alert.getByText(/reload the page/)).toBeVisible()
    await popup.openDetailedSelection()
    await popup.selectResource("Reading pack")
    await popup.download()
    await expect(alert).toHaveCount(0)
  })

  test("a file link that cannot be reached does not hold up the other files", async ({
    extension,
    moodle,
  }) => {
    // Before a file is downloaded the service worker fetches its Moodle link to find the real
    // file URL. When that request fails (connection lost, Moodle down for a moment) the file
    // counts as failed and the download still ends.
    moodle.override("/mod/resource/view.php?id=1010", { networkError: true })
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.downloadButton.click()
    await extension.expectDownloads([
      "Marine Biology 101/Course syllabus.pdf",
      "Marine Biology 101/Lecture 1 slides.pdf",
      "Marine Biology 101/Plankton diagram.png",
      "Marine Biology 101/Reading pack.zip",
      "Marine Biology 101/Tide table.pdf",
      "Marine Biology 101/field-guide.pdf",
      "Marine Biology 101/reef-dive.mp4",
    ])
    await expect(popup.page.getByText("Done!")).toBeVisible({ timeout: 10_000 })
  })

  test("cancel also stops a file that the server has not sent yet", async ({
    extension,
    moodle,
  }) => {
    let release!: () => void
    const waitFor = new Promise<void>((resolve) => {
      release = resolve
    })
    const slowFile = "/pluginfile.php/6008/mod_label/intro/field-guide.pdf"
    moodle.override(slowFile, { waitFor, body: "late", contentType: "application/pdf" })
    const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()
    await popup.selectResource("field-guide.pdf")

    await popup.downloadButton.click()
    await expect.poll(() => moodle.requestsTo(slowFile)).toHaveLength(1)
    await popup.page.getByRole("button", { name: "Cancel" }).click()
    await expect
      .poll(async () => (await extension.messages("DOWNLOAD_PROGRESS")).at(-1)?.isDone)
      .toBe(true)
    release()

    await expect.poll(() => extension.downloadStates()).toEqual(["interrupted"])
    expect(extension.downloadedFiles()).toEqual([])
  })
})

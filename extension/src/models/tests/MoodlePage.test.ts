import { afterEach, describe, expect, it, vi } from "vitest"

vi.unmock("p-limit")

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import MoodlePage, { MAX_CONCURRENT_HEAD_REQUESTS } from "../MoodlePage"
import { createMemoryPageStorage } from "../../tracking/tests/memoryPageStorage"
import { parseDocument } from "@shared/tests/parseDocument"

class TestPage extends MoodlePage {
  readonly pageType = "course"
}

class CustomSectionPage extends TestPage {
  protected getSectionName(): string {
    return "Overridden section"
  }
}

describe("MoodlePage", () => {
  it("uses the overridable section-name parser for resources and activities", async () => {
    const document = parseDocument(`
      <html><body><main id="region-main">
        <li id="module-1" class="activity resource">
          <a href="https://moodle.example.edu/mod/resource/view.php?id=1">
            <span class="instancename">Lecture notes</span>
          </a>
        </li>
        <li id="module-2" class="activity modtype_assign">
          <a href="https://moodle.example.edu/mod/assign/view.php?id=2">
            <span class="instancename">Assignment</span>
          </a>
        </li>
      </main></body></html>
    `)
    const page = new CustomSectionPage(
      "https://moodle.example.edu/course/view.php?id=42",
      document,
      { ...defaultExtensionOptions }
    )

    await page.scan(createMemoryPageStorage({ options: defaultExtensionOptions }))

    expect(page.resources[0].section).toBe("Overridden section")
    expect(page.activities[0].section).toBe("Overridden section")
  })

  describe("folder shown on the course page", () => {
    const origin = "https://moodle.example.edu"
    const folderFiles = `${origin}/pluginfile.php/27/mod_folder/content/0`

    it("lists its files once and names the ZIP file that contains them", async () => {
      const document = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-13" class="activity folder modtype_folder">
            <div class="no-overflow">
              <a href="${origin}/pluginfile.php/27/mod_folder/intro/reading-order.pdf">Reading order</a>
            </div>
            <div class="foldertree">
              <span class="fp-filename">Inline handouts</span>
              <a href="${folderFiles}/Extra/handout-b.pdf?forcedownload=1">handout-b.pdf</a>
              <a href="${folderFiles}/handout-a.pdf?forcedownload=1">handout-a.pdf</a>
            </div>
            <form method="post" action="${origin}/mod/folder/download_folder.php">
              <input type="hidden" name="id" value="13" />
              <button type="submit">Download folder</button>
            </form>
          </li>
          <li id="module-14" class="activity modtype_label">
            <a href="${origin}/pluginfile.php/28/mod_label/intro/label-handout.pdf">Handout</a>
          </li>
        </main></body></html>
      `)
      const options = { ...defaultExtensionOptions, downloadFolderAsZip: true }
      const page = new TestPage(`${origin}/course/view.php?id=42`, document, options)

      await page.scan(createMemoryPageStorage({ options }))

      const folderArchiveURL = `${origin}/mod/folder/download_folder.php?id=13`
      expect(
        page.resources.map((resource) => [
          resource.name,
          resource.type,
          resource.partOfFolder,
          resource.folderArchiveURL,
        ])
      ).toEqual([
        ["reading-order.pdf", "pluginfile", "Inline handouts", undefined],
        ["handout-b.pdf", "pluginfile", "Inline handouts", folderArchiveURL],
        ["handout-a.pdf", "pluginfile", "Inline handouts", folderArchiveURL],
        ["label-handout.pdf", "pluginfile", "", undefined],
      ])
    })

    it("names no ZIP file when an archive is no longer available", async () => {
      const file = `${folderFiles}/handout.pdf`
      const document = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-13" class="activity folder modtype_folder">
            <span class="fp-filename">Inline handouts</span>
            <a href="${file}">handout.pdf</a>
            <form action="${origin}/mod/folder/download_folder.php">
              <input name="id" value="13" />
            </form>
          </li>
        </main></body></html>
      `)
      const options = { ...defaultExtensionOptions, downloadFolderAsZip: true }
      const page = new TestPage(`${origin}/course/view.php?id=42`, document, options)
      const storage = createMemoryPageStorage({ options })
      await page.scan(storage)
      expect(page.resources.map((resource) => resource.folderArchiveURL)).toEqual([
        `${origin}/mod/folder/download_folder.php?id=13`,
      ])

      document.querySelector("form")?.remove()
      await page.scan(storage)
      expect(page.resources.map((resource) => resource.href)).toEqual([file])
      expect(page.resources[0]).not.toHaveProperty("folderArchiveURL")
      expect(page.getNumberOfUpdates()).toBe(0)
    })

    it("keeps the subfolders of its files when it is not downloaded as a ZIP file", async () => {
      const document = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-13" class="activity folder modtype_folder">
            <div class="foldertree">
              <span class="fp-filename">Inline handouts</span>
              <a href="${folderFiles}/Extra/Week%201/handout-b.pdf?forcedownload=1">handout-b.pdf</a>
              <a href="${folderFiles}/handout-a.pdf?forcedownload=1">handout-a.pdf</a>
            </div>
          </li>
        </main></body></html>
      `)
      const options = { ...defaultExtensionOptions, downloadFolderAsZip: false }
      const page = new TestPage(`${origin}/course/view.php?id=42`, document, options)

      await page.scan(createMemoryPageStorage({ options }))

      expect(
        page.resources.map((resource) => [
          resource.name,
          resource.partOfFolder,
          resource.subfolders,
        ])
      ).toEqual([
        ["handout-b.pdf", "Inline handouts", ["Extra", "Week 1"]],
        ["handout-a.pdf", "Inline handouts", undefined],
      ])
    })
  })

  describe("folder with closed subfolders", () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    const origin = "https://moodle.example.edu"
    const courseLink = `${origin}/course/view.php?id=42`
    const folderFiles = `${origin}/pluginfile.php/27/mod_folder/content/0`
    const folderArchiveURL = `${origin}/mod/folder/download_folder.php?id=13`
    const options = { ...defaultExtensionOptions, downloadFolderAsZip: true }

    const closedSubfolder = `
      <table class="ygtvtable ygtvdepth1 ygtv-collapsed"><tbody><tr>
        <td class="ygtvcell ygtvtp"><a href="#" class="ygtvspacer">&nbsp;</a></td>
        <td class="ygtvcell ygtvcontent"><span class="fp-filename">Extra</span></td>
      </tr></tbody></table>
      <div class="ygtvchildren" style="display:none;"></div>
    `
    const subfolderBeforeScriptsRan = `
      <ul><li>
        <span class="fp-filename">Extra</span>
        <ul><li><a href="${folderFiles}/Extra/handout-b.pdf">handout-b.pdf</a></li></ul>
      </li></ul>
    `

    function courseDocument(folderTree: string): Document {
      const document = parseDocument(`
        <html><body><main id="region-main">
          <li id="section-1" aria-label="Week 1"><ul>
            <li id="module-13" class="activity folder modtype_folder">
              <span class="fp-filename">Inline handouts</span>
              <div class="filemanager">${folderTree}</div>
              <form action="${origin}/mod/folder/download_folder.php">
                <input name="id" value="13" />
              </form>
            </li>
          </ul></li>
        </main></body></html>
      `)
      return document
    }

    it("lists the files that Moodle leaves out until the subfolder is opened", async () => {
      const page = new TestPage(courseLink, courseDocument(closedSubfolder), options)
      const documents = { [courseLink]: courseDocument(subfolderBeforeScriptsRan) }

      await page.scan(createMemoryPageStorage({ options, documents }))

      expect(page.resources).toEqual([
        expect.objectContaining({
          name: "handout-b.pdf",
          section: "Week 1",
          partOfFolder: "Inline handouts",
          subfolders: ["Extra"],
          folderArchiveURL,
        }),
      ])
    })

    it("lists all files when Moodle draws the folder during the scan", async () => {
      const document = courseDocument(subfolderBeforeScriptsRan)
      const documents = { [courseLink]: courseDocument(subfolderBeforeScriptsRan) }
      const storage = createMemoryPageStorage({ options, documents })
      storage.getOptions = async () => {
        const folder = document.querySelector(".filemanager")
        if (folder) folder.innerHTML = closedSubfolder
        return options
      }

      const page = new TestPage(courseLink, document, options)
      await page.scan(storage)

      expect(page.resources.map((resource) => resource.name)).toEqual(["handout-b.pdf"])
    })

    it("keeps the list of files complete while a later scan loads the page", async () => {
      const page = new TestPage(courseLink, courseDocument(closedSubfolder), options)
      const storage = createMemoryPageStorage({ options })
      const listedDuringLoad: number[] = []
      storage.fetchDocument = async () => {
        listedDuringLoad.push(page.resources.length)
        return courseDocument(subfolderBeforeScriptsRan)
      }

      await page.scan(storage)
      await page.scan(storage)

      expect(listedDuringLoad).toEqual([0, 1])
    })

    it("does not announce the files as new after the student opens the subfolder", async () => {
      const storage = createMemoryPageStorage({
        options,
        documents: { [courseLink]: courseDocument(subfolderBeforeScriptsRan) },
      })
      await new TestPage(courseLink, courseDocument(closedSubfolder), options).scan(storage)

      const laterVisit = new TestPage(
        courseLink,
        courseDocument(subfolderBeforeScriptsRan),
        options
      )
      await laterVisit.scan(storage)

      expect(laterVisit.resources).toHaveLength(1)
      expect(laterVisit.getNumberOfUpdates()).toBe(0)
    })

    it("does not announce the files as new when the folder was seen as its ZIP file", async () => {
      const dateOfFile = "Mon, 01 Jan 2024 12:00:00 GMT"
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(null, { headers: { "last-modified": dateOfFile } }))
      )
      const optionsWithFileUpdates = { ...options, detectFileUpdates: true }
      const storage = createMemoryPageStorage({
        options: optionsWithFileUpdates,
        documents: { [courseLink]: courseDocument(subfolderBeforeScriptsRan) },
        courseData: {
          [courseLink]: {
            seenResources: [folderArchiveURL],
            newResources: [],
            seenActivities: [],
            newActivities: [],
            lastModifiedHeaders: {},
          },
        },
      })
      const page = new TestPage(courseLink, courseDocument(closedSubfolder), optionsWithFileUpdates)

      await page.scan(storage)
      expect(page.resources).toHaveLength(1)
      expect(page.getNumberOfUpdates()).toBe(0)

      await page.scan(storage)
      expect(page.getNumberOfUpdates()).toBe(0)
    })

    it("still lists the visible files when the page cannot be loaded again", async () => {
      const visibleFile = `<a href="${folderFiles}/handout-a.pdf">handout-a.pdf</a>`
      const page = new TestPage(courseLink, courseDocument(visibleFile + closedSubfolder), options)
      const storage = createMemoryPageStorage({ options })
      storage.fetchDocument = () => Promise.reject(new Error("Failed to fetch"))

      await page.scan(storage)

      expect(page.resources.map((resource) => resource.name)).toEqual(["handout-a.pdf"])
    })
  })

  describe("link activities", () => {
    const origin = "https://moodle.example.edu"
    const courseLink = `${origin}/course/view.php?id=42`

    function linkModule(id: number, name: string, icon: string | null): string {
      const image = icon === null ? "" : `<img class="activityicon" src="${icon}" alt="">`
      return `
        <li id="module-${id}" class="activity url modtype_url">
          <a href="${origin}/mod/url/view.php?id=${id}">
            ${image}<span class="instancename">${name}<span class="accesshide"> URL</span></span>
          </a>
        </li>`
    }

    async function scan(body: string, link = courseLink): Promise<MoodlePage> {
      const document = parseDocument(
        `<html><body><main id="region-main">${body}</main></body></html>`
      )
      const page = new TestPage(link, document, {
        ...defaultExtensionOptions,
      })
      await page.scan(createMemoryPageStorage({ options: defaultExtensionOptions }))
      return page
    }

    function fileModule(name: string, icon: string): string {
      return `
        <li id="module-1" class="activity resource">
          <img class="activityicon" src="../theme/image.php/${icon}">
          <a href="${origin}/mod/resource/view.php?id=1">
            <span class="instancename">${name}</span>
          </a>
        </li>`
    }

    it.each([
      ["boostcustom/core/1683807935/f/pdf-24", "PDF"],
      ["boost/core/1/f/pdf?filtericon=1", "PDF"],
      ["boostcustom/core/1683807935/f/jpeg-24", "IMAGE"],
      ["_s/classic/core/1/f/spreadsheet-24?filtericon=1", "SPREADSHEET"],
      ["boost/core/1/f/calc", "SPREADSHEET"],
      ["boost/core/1/f/document-monologo", "DOCUMENT"],
      ["boost/core/1/f/base-24", "DATABASE"],
      ["boost/core/1/f/writer", "DOCUMENT"],
      ["boost/core/1/f/mpeg-monologo", "VIDEO"],
      ["boost/core/1/f/impress-24", "PRESENTATION"],
      ["?component=core&image=f%2Fpowerpoint-24&rev=1", "PRESENTATION"],
      ["?image=f/video", "VIDEO"],
      ["boost/core/1/f/archive", "ARCHIVE"],
      ["boost_union_ohm/resource/1/monologo?filtericon=1", undefined],
      ["boost/core/1/f/unknown", undefined],
      ["boost/core/1/f/unknown-24", undefined],
      ["boost/core/1/f/folder", undefined],
      ["boost/core/1/f/custom", undefined],
    ])("stores the file type of the icon %s without renaming the file", async (icon, fileType) => {
      const page = await scan(fileModule("Lecture notes", icon))

      expect(page.resources[0].name).toBe("Lecture notes")
      expect(page.resources[0].fileType).toBe(fileType)
    })

    it("reads the file type from the name when the icon is the same for every file", async () => {
      const genericIcon = "boost_union_ohm/resource/1/monologo?filtericon=1"

      const withExtension = await scan(fileModule("Grades.xlsx", genericIcon))
      const withoutExtension = await scan(fileModule("Exercise 1.2", genericIcon))

      expect(withExtension.resources[0].fileType).toBe("SPREADSHEET")
      expect(withoutExtension.resources[0].fileType).toBeUndefined()
    })

    it("trusts the icon over an extension in the name", async () => {
      const page = await scan(fileModule("Export as slides.pdf", "boost/core/1/f/powerpoint"))

      expect(page.resources[0].name).toBe("Export as slides.pdf")
      expect(page.resources[0].fileType).toBe("PRESENTATION")
    })

    it("stores the file type of files that are linked in a text", async () => {
      const page = await scan(`
        <section id="section-1" aria-label="Week 1">
          <a href="${origin}/pluginfile.php/11/mod_label/intro/reading-list.docx">Reading</a>
          <a href="${origin}/pluginfile.php/11/mod_label/intro/recording.MP4">Recording</a>
          <a href="${origin}/pluginfile.php/11/mod_label/intro/README">Readme</a>
        </section>
      `)

      expect(page.resources.map((resource) => [resource.name, resource.fileType])).toEqual([
        ["reading-list.docx", "DOCUMENT"],
        ["recording.MP4", "VIDEO"],
        ["README", undefined],
      ])
    })

    it("lists links to websites as activities instead of files", async () => {
      const page = await scan(`
        <section id="section-1" aria-label="Week 1">
          ${linkModule(1, "Course website", `${origin}/theme/image.php/boost/url/1700000000/monologo?filtericon=1`)}
          ${linkModule(2, "Old style link", `${origin}/theme/image.php/boost/url/1700000000/icon`)}
          ${linkModule(3, "No slash arguments", `${origin}/theme/image.php?theme=boost&component=url&rev=1700000000&image=monologo`)}
          ${linkModule(4, "Video link", `${origin}/theme/image.php/boost/format_tiles/1700000000/play`)}
          ${linkModule(5, "Link without icon", null)}
        </section>
      `)

      expect(page.resources).toEqual([])
      expect(page.activities).toMatchObject([
        {
          href: `${origin}/mod/url/view.php?id=1`,
          name: "Course website",
          section: "Week 1",
          type: "activity",
          activityType: "url",
        },
        { href: `${origin}/mod/url/view.php?id=2`, name: "Old style link" },
        { href: `${origin}/mod/url/view.php?id=3`, name: "No slash arguments" },
        { href: `${origin}/mod/url/view.php?id=4`, name: "Video link" },
        { href: `${origin}/mod/url/view.php?id=5`, name: "Link without icon" },
      ])
    })

    it("keeps links to files as downloadable resources", async () => {
      const page = await scan(`
        <section id="section-1" aria-label="Week 1">
          ${linkModule(1, "Paper", `${origin}/theme/image.php/boost/core/1700000000/f/pdf?filtericon=1`)}
          ${linkModule(2, "Old style paper", `${origin}/theme/image.php/boost/core/1700000000/f/pdf-24`)}
          ${linkModule(3, "Recording", `${origin}/theme/image.php?theme=boost&component=core&rev=1700000000&image=f%2Fvideo`)}
        </section>
      `)

      expect(page.activities).toEqual([])
      expect(page.resources).toMatchObject([
        {
          href: `${origin}/mod/url/view.php?id=1`,
          name: "Paper",
          fileType: "PDF",
          section: "Week 1",
          type: "url",
        },
        {
          href: `${origin}/mod/url/view.php?id=2`,
          name: "Old style paper",
          fileType: "PDF",
          type: "url",
        },
        {
          href: `${origin}/mod/url/view.php?id=3`,
          name: "Recording",
          fileType: "VIDEO",
          type: "url",
        },
      ])
    })

    it("does not number a section for a link that cannot be opened", async () => {
      const page = await scan(`
        <section id="section-1" aria-label="Week 1">
          <li id="module-1" class="activity url modtype_url">
            <span class="instancename">Restricted link</span>
          </li>
        </section>
        <section id="section-2" aria-label="Week 2">
          <li id="module-2" class="activity resource modtype_resource">
            <a href="${origin}/mod/resource/view.php?id=2">
              <span class="instancename">Notes</span>
            </a>
          </li>
        </section>
      `)

      expect(page.activities).toEqual([])
      expect(page.resources).toMatchObject([{ name: "Notes", section: "Week 2", sectionIndex: 1 }])
    })

    it("does not list a link twice on a page without a module list", async () => {
      const page = await scan(`
        <a href="${origin}/mod/url/view.php?id=1">
          <img class="activityicon" src="${origin}/theme/image.php/boost/url/1700000000/monologo?filtericon=1" alt="">
          <span class="instancename">Course website</span>
        </a>
      `)

      expect(page.resources).toEqual([])
      expect(page.activities.map((activity) => activity.href)).toEqual([
        `${origin}/mod/url/view.php?id=1`,
      ])
    })
  })

  describe("update detection", () => {
    const origin = "https://moodle.example.edu"
    const notes = `${origin}/mod/resource/view.php?id=1`
    const paper = `${origin}/mod/url/view.php?id=2`
    const options = { ...defaultExtensionOptions, detectFileUpdates: true }

    function createPage(): MoodlePage {
      const document = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-1" class="activity resource modtype_resource">
            <a href="${notes}"><span class="instancename">Notes</span></a>
          </li>
          <li id="module-2" class="activity url modtype_url">
            <a href="${paper}">
              <img class="activityicon" src="${origin}/theme/image.php/boost/core/1/f/pdf" alt="">
              <span class="instancename">Paper</span>
            </a>
          </li>
        </main></body></html>
      `)
      return new TestPage(`${origin}/course/view.php?id=42`, document, {
        ...options,
      })
    }

    /** Answers the request for the date of a file, or fails it like the browser does. */
    function stubDates(dates: Record<string, string | Error>) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (href: string) => {
          const date = dates[href]
          if (date instanceof Error) throw date
          return { ok: true, status: 200, headers: new Headers({ "last-modified": date }) }
        })
      )
    }

    const blocked = new TypeError("Failed to fetch")
    const monday = "Mon, 02 Nov 2026 10:00:00 GMT"
    const tuesday = "Tue, 03 Nov 2026 10:00:00 GMT"

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it("scans a course when the date of a file cannot be looked up", async () => {
      // The link leads to another website, whose answer the browser does not let the page read
      stubDates({ [notes]: monday, [paper]: blocked })
      const page = createPage()

      await page.scan(createMemoryPageStorage({ options }))

      expect(page.resources.map((r) => [r.name, r.lastModified])).toEqual([
        ["Notes", monday],
        ["Paper", undefined],
      ])
    })

    it("does not report a file as updated when its date cannot be looked up", async () => {
      const storage = createMemoryPageStorage({ options })
      const scan = async () => {
        const page = createPage()
        await page.scan(storage)
        return page.resources.map((r) => [r.name, r.isUpdated, r.lastModified])
      }

      stubDates({ [notes]: monday, [paper]: blocked })
      await scan()

      // The request for a file fails once, e.g. because the connection dropped
      stubDates({ [notes]: blocked, [paper]: blocked })
      expect(await scan()).toEqual([
        ["Notes", false, monday],
        ["Paper", false, undefined],
      ])

      stubDates({ [notes]: tuesday, [paper]: blocked })
      expect(await scan()).toEqual([
        ["Notes", true, tuesday],
        ["Paper", false, undefined],
      ])
    })
  })

  describe("pluginfile ordering and concurrent HEAD batching", () => {
    const origin = "https://moodle.example.edu"
    const courseLink = `${origin}/course/view.php?id=42`
    const HEAD_METHOD = "HEAD"
    const LAST_MODIFIED_HEADER = "last-modified"
    const CONCURRENCY_TEST_FILE_COUNT = MAX_CONCURRENT_HEAD_REQUESTS * 2 + 2
    const EVENT_LOOP_TICK_MS = 0

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    function createDeferred<T>() {
      let resolve!: (value: T) => void
      const promise = new Promise<T>((res) => {
        resolve = res
      })
      return { promise, resolve }
    }

    function waitForEventLoopTick(): Promise<void> {
      return new Promise((resolve) => setTimeout(resolve, EVENT_LOOP_TICK_MS))
    }

    it.each([false, true])(
      "lists every linked pluginfile occurrence while sending one HEAD request per unique href when detectFileUpdates is %s",
      async (detectFileUpdates) => {
        const firstFile = `${origin}/pluginfile.php/10/mod_label/intro/guide.pdf`
        const secondFile = `${origin}/pluginfile.php/10/mod_label/intro/slides.pdf`
        const imageFile = `${origin}/pluginfile.php/10/mod_label/intro/diagram.png`
        const document = parseDocument(`
          <html><body><main id="region-main">
            <section id="section-1" aria-label="Week 1">
              <li id="module-1" class="activity modtype_label">
                <a href="${firstFile}">Guide</a>
                <a href="${secondFile}">Slides</a>
                <img src="${imageFile}" alt="" />
              </li>
            </section>
            <section id="section-2" aria-label="Week 2">
              <li id="module-2" class="activity modtype_label">
                <a href="${firstFile}">Guide again</a>
                <img src="${imageFile}" alt="" />
              </li>
            </section>
          </main></body></html>
        `)

        const requestedUrls: string[] = []
        const dateHeader = "Mon, 02 Nov 2026 10:00:00 GMT"
        vi.stubGlobal(
          "fetch",
          vi.fn(async (href: string) => {
            requestedUrls.push(href)
            return {
              ok: true,
              status: 200,
              headers: new Headers({ [LAST_MODIFIED_HEADER]: dateHeader }),
            }
          })
        )

        const options = {
          ...defaultExtensionOptions,
          detectFileUpdates,
          includeImage: true,
        }
        const page = new TestPage(courseLink, document, options)
        await page.scan(createMemoryPageStorage({ options }))

        expect(
          page.resources.map((resource) => [
            resource.href,
            resource.section,
            resource.resourceIndex,
          ])
        ).toEqual([
          [firstFile, "Week 1", 1],
          [secondFile, "Week 1", 2],
          [firstFile, "Week 2", 3],
          [imageFile, "Week 1", 4],
          [imageFile, "Week 2", 5],
        ])
        if (detectFileUpdates) {
          expect(requestedUrls).toEqual([firstFile, secondFile, imageFile])
          expect(page.resources.map((resource) => resource.lastModified)).toEqual([
            dateHeader,
            dateHeader,
            dateHeader,
            dateHeader,
            dateHeader,
          ])
        } else {
          expect(requestedUrls).toEqual([])
        }
      }
    )

    it("lists an embedded video once when the player renders both a source tag and a fallback link", async () => {
      const videoUrl = `${origin}/pluginfile.php/8556/mod_label/intro/lecture.mp4`
      const document = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-1" class="activity modtype_label">
            <video controls="true">
              <source src="${videoUrl}" type="video/mp4" />
              <a href="${videoUrl}" class="vjs-hidden">${videoUrl}</a>
            </video>
          </li>
        </main></body></html>
      `)

      const options = { ...defaultExtensionOptions, detectFileUpdates: false }
      const page = new TestPage(courseLink, document, options)
      await page.scan(createMemoryPageStorage({ options }))

      expect(page.resources.map((resource) => [resource.href, resource.resourceIndex])).toEqual([
        [videoUrl, 1],
      ])
    })

    it("assigns sequential resourceIndex in DOM order even when HEAD responses resolve out of order", async () => {
      const moduleFile = `${origin}/mod/resource/view.php?id=1`
      const firstPluginFile = `${origin}/pluginfile.php/10/mod_label/intro/a.pdf`
      const secondPluginFile = `${origin}/pluginfile.php/10/mod_label/intro/b.pdf`
      const firstImage = `${origin}/pluginfile.php/10/mod_label/intro/c.png`
      const secondImage = `${origin}/pluginfile.php/10/mod_label/intro/d.png`

      const document = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-1" class="activity resource modtype_resource">
            <a href="${moduleFile}"><span class="instancename">Syllabus</span></a>
          </li>
          <li id="module-2" class="activity modtype_label">
            <a href="${firstPluginFile}">A</a>
            <a href="${secondPluginFile}">B</a>
            <img src="${firstImage}" alt="" />
            <img src="${secondImage}" alt="" />
          </li>
        </main></body></html>
      `)

      const expectedDates: Record<string, string> = {
        [moduleFile]: "Mon, 02 Nov 2026 08:00:00 GMT",
        [firstPluginFile]: "Mon, 02 Nov 2026 09:00:00 GMT",
        [secondPluginFile]: "Mon, 02 Nov 2026 10:00:00 GMT",
        [firstImage]: "Mon, 02 Nov 2026 11:00:00 GMT",
        [secondImage]: "Mon, 02 Nov 2026 12:00:00 GMT",
      }
      const pendingByUrl = new Map<string, ReturnType<typeof createDeferred<Response>>>()
      vi.stubGlobal(
        "fetch",
        vi.fn((href: string) => {
          const deferred = createDeferred<Response>()
          pendingByUrl.set(href, deferred)
          return deferred.promise
        })
      )

      const options = {
        ...defaultExtensionOptions,
        detectFileUpdates: true,
        includeImage: true,
      }
      const page = new TestPage(courseLink, document, options)
      const scanPromise = page.scan(createMemoryPageStorage({ options }))

      const orderedUrls = [moduleFile, firstPluginFile, secondPluginFile, firstImage, secondImage]
      await vi.waitFor(() => {
        expect(pendingByUrl.size).toBe(orderedUrls.length)
      })

      for (const href of [...orderedUrls].reverse()) {
        pendingByUrl.get(href)?.resolve({
          ok: true,
          status: 200,
          headers: new Headers({ [LAST_MODIFIED_HEADER]: expectedDates[href] }),
        } as Response)
      }

      await scanPromise

      expect(
        page.resources.map((resource) => [
          resource.href,
          resource.resourceIndex,
          resource.lastModified,
        ])
      ).toEqual(orderedUrls.map((href, index) => [href, index + 1, expectedDates[href]]))
    })

    it("assigns sequential resourceIndex in DOM order in the fallback branch", async () => {
      const firstFile = `${origin}/mod/resource/view.php?id=10`
      const secondFile = `${origin}/mod/resource/view.php?id=11`
      const firstPluginFile = `${origin}/pluginfile.php/20/mod_page/content/1/one.pdf`
      const secondPluginFile = `${origin}/pluginfile.php/20/mod_page/content/1/two.pdf`
      const imageFile = `${origin}/pluginfile.php/20/mod_page/content/1/photo.png`
      const folderLink = `${origin}/mod/folder/view.php?id=30`

      const document = parseDocument(`
        <html><body><main id="region-main">
          <a href="${firstFile}"><span class="instancename">First</span></a>
          <a href="${secondFile}"><span class="instancename">Second</span></a>
          <a href="${firstPluginFile}">One</a>
          <a href="${firstPluginFile}">One again</a>
          <a href="${secondPluginFile}">Two</a>
          <img src="${imageFile}" alt="" />
          <a href="${folderLink}"><span class="instancename">Folder</span></a>
        </main></body></html>
      `)

      const pendingResolvers: Array<() => void> = []
      const dateHeader = "Tue, 03 Nov 2026 10:00:00 GMT"
      vi.stubGlobal(
        "fetch",
        vi.fn(
          () =>
            new Promise((resolve) => {
              pendingResolvers.push(() =>
                resolve({
                  ok: true,
                  status: 200,
                  headers: new Headers({ [LAST_MODIFIED_HEADER]: dateHeader }),
                })
              )
            })
        )
      )

      const options = {
        ...defaultExtensionOptions,
        detectFileUpdates: true,
        includeImage: true,
      }
      const page = new TestPage(courseLink, document, options)
      const scanPromise = page.scan(createMemoryPageStorage({ options }))

      const uniqueUrls = [
        firstFile,
        secondFile,
        firstPluginFile,
        secondPluginFile,
        imageFile,
        folderLink,
      ]
      const expectedUrls = [
        firstFile,
        secondFile,
        firstPluginFile,
        firstPluginFile,
        secondPluginFile,
        imageFile,
        folderLink,
      ]
      await vi.waitFor(() => {
        expect(pendingResolvers).toHaveLength(uniqueUrls.length)
      })
      for (const resolve of [...pendingResolvers].reverse()) {
        resolve()
      }

      await scanPromise

      expect(
        page.resources.map((resource) => [
          resource.href,
          resource.resourceIndex,
          resource.lastModified,
        ])
      ).toEqual(expectedUrls.map((href, index) => [href, index + 1, dateHeader]))
    })

    it("batches HEAD requests concurrently up to MAX_CONCURRENT_HEAD_REQUESTS", async () => {
      const modulesMarkup = Array.from({ length: CONCURRENCY_TEST_FILE_COUNT }, (_, index) => {
        const id = index + 1
        return `
          <li id="module-${id}" class="activity resource modtype_resource">
            <a href="${origin}/mod/resource/view.php?id=${id}">
              <span class="instancename">File ${id}</span>
            </a>
          </li>`
      }).join("")
      const document = parseDocument(
        `<html><body><main id="region-main">${modulesMarkup}</main></body></html>`
      )

      let inFlight = 0
      let maxInFlight = 0
      let totalRequests = 0
      const pendingResolvers: Array<() => void> = []
      const dateHeader = "Wed, 04 Nov 2026 10:00:00 GMT"

      vi.stubGlobal(
        "fetch",
        vi.fn((_href: string, init?: RequestInit) => {
          expect(init?.method).toBe(HEAD_METHOD)
          inFlight += 1
          totalRequests += 1
          maxInFlight = Math.max(maxInFlight, inFlight)
          return new Promise((resolve) => {
            pendingResolvers.push(() => {
              inFlight -= 1
              resolve({
                ok: true,
                status: 200,
                headers: new Headers({ [LAST_MODIFIED_HEADER]: dateHeader }),
              })
            })
          })
        })
      )

      const options = { ...defaultExtensionOptions, detectFileUpdates: true }
      const page = new TestPage(courseLink, document, options)
      const scanPromise = page.scan(createMemoryPageStorage({ options }))

      await vi.waitFor(() => {
        expect(pendingResolvers).toHaveLength(MAX_CONCURRENT_HEAD_REQUESTS)
      })
      await waitForEventLoopTick()
      expect(inFlight).toBe(MAX_CONCURRENT_HEAD_REQUESTS)
      expect(maxInFlight).toBe(MAX_CONCURRENT_HEAD_REQUESTS)

      while (totalRequests < CONCURRENCY_TEST_FILE_COUNT || pendingResolvers.length > 0) {
        const nextResolve = pendingResolvers.shift()
        if (nextResolve) {
          nextResolve()
        }
        await waitForEventLoopTick()
        expect(inFlight).toBeLessThanOrEqual(MAX_CONCURRENT_HEAD_REQUESTS)
      }

      await scanPromise

      expect(totalRequests).toBe(CONCURRENCY_TEST_FILE_COUNT)
      expect(maxInFlight).toBe(MAX_CONCURRENT_HEAD_REQUESTS)
      expect(page.resources).toHaveLength(CONCURRENCY_TEST_FILE_COUNT)
      expect(page.resources.map((resource) => resource.resourceIndex)).toEqual(
        Array.from({ length: CONCURRENCY_TEST_FILE_COUNT }, (_, index) => index + 1)
      )
      expect(page.resources.every((resource) => resource.lastModified === dateHeader)).toBe(true)
    })

    it("deduplicates HEAD requests for ordinary resources sharing the same href", async () => {
      const sharedHref = `${origin}/mod/resource/view.php?id=99`
      const dateHeader = "Thu, 05 Nov 2026 10:00:00 GMT"
      const networkError = new TypeError("Failed to fetch")
      const options = { ...defaultExtensionOptions, detectFileUpdates: true }

      const createSharedHrefPage = () => {
        const document = parseDocument(`
          <html><body><main id="region-main">
            <li id="module-1" class="activity resource modtype_resource">
              <a href="${sharedHref}"><span class="instancename">Handout A</span></a>
            </li>
            <li id="module-2" class="activity resource modtype_resource">
              <a href="${sharedHref}"><span class="instancename">Handout B</span></a>
            </li>
          </main></body></html>
        `)
        return new TestPage(courseLink, document, options)
      }

      const succeedingFetch = vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ [LAST_MODIFIED_HEADER]: dateHeader }),
      }))
      vi.stubGlobal("fetch", succeedingFetch)

      const storage = createMemoryPageStorage({ options })
      const firstPage = createSharedHrefPage()
      await firstPage.scan(storage)

      expect(succeedingFetch).toHaveBeenCalledTimes(1)
      expect(succeedingFetch).toHaveBeenCalledWith(sharedHref, { method: HEAD_METHOD })
      expect(
        firstPage.resources.map((resource) => [resource.name, resource.href, resource.lastModified])
      ).toEqual([
        ["Handout A", sharedHref, dateHeader],
        ["Handout B", sharedHref, dateHeader],
      ])

      const failingFetch = vi.fn(async () => {
        throw networkError
      })
      vi.stubGlobal("fetch", failingFetch)

      const freshPage = createSharedHrefPage()
      await freshPage.scan(createMemoryPageStorage({ options }))

      expect(failingFetch).toHaveBeenCalledTimes(1)
      expect(failingFetch).toHaveBeenCalledWith(sharedHref, { method: HEAD_METHOD })
      expect(
        freshPage.resources.map((resource) => [
          resource.name,
          resource.lastModified,
          resource.isUpdated,
        ])
      ).toEqual([
        ["Handout A", undefined, false],
        ["Handout B", undefined, false],
      ])

      failingFetch.mockClear()

      const rescanPage = createSharedHrefPage()
      await rescanPage.scan(storage)

      expect(failingFetch).toHaveBeenCalledTimes(1)
      expect(failingFetch).toHaveBeenCalledWith(sharedHref, { method: HEAD_METHOD })
      expect(
        rescanPage.resources.map((resource) => [
          resource.name,
          resource.lastModified,
          resource.isUpdated,
        ])
      ).toEqual([
        ["Handout A", dateHeader, false],
        ["Handout B", dateHeader, false],
      ])
    })

    it("treats unsuccessful HTTP HEAD responses as unknown dates without flagging false updates", async () => {
      const sharedHref = `${origin}/mod/resource/view.php?id=100`
      const storedDate = "Mon, 02 Nov 2026 10:00:00 GMT"
      const errorPageDate = "Fri, 06 Nov 2026 10:00:00 GMT"
      const options = { ...defaultExtensionOptions, detectFileUpdates: true }
      const createPage = () =>
        new TestPage(
          courseLink,
          parseDocument(`
            <html><body><main id="region-main">
              <li id="module-1" class="activity resource modtype_resource">
                <a href="${sharedHref}"><span class="instancename">Syllabus</span></a>
              </li>
            </main></body></html>
          `),
          options
        )

      const storage = createMemoryPageStorage({ options })
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({
          ok: true,
          status: 200,
          headers: new Headers({ [LAST_MODIFIED_HEADER]: storedDate }),
        }))
      )
      await createPage().scan(storage)

      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({
          ok: false,
          status: 503,
          headers: new Headers({ [LAST_MODIFIED_HEADER]: errorPageDate }),
        }))
      )
      const rescanPage = createPage()
      await rescanPage.scan(storage)

      expect(rescanPage.resources).toMatchObject([
        { name: "Syllabus", lastModified: storedDate, isUpdated: false },
      ])
    })

    it("does not duplicate embedded media players in closed folders", async () => {
      const videoUrl = `${origin}/pluginfile.php/10/mod_folder/content/0/lecture.mp4`
      const closedFileUrl = `${origin}/pluginfile.php/10/mod_folder/content/0/Extra/notes.pdf`
      const liveDocument = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-50" class="activity folder modtype_folder">
            <div class="instancename">Media folder</div>
            <div class="filemanager">
              <table class="ygtvtable ygtvdepth1 ygtv-collapsed"><tbody><tr>
                <td class="ygtvcell ygtvtp"><a href="#" class="ygtvspacer">&nbsp;</a></td>
                <td class="ygtvcell ygtvcontent"><span class="fp-filename">Extra</span></td>
              </tr></tbody></table>
              <div class="ygtvchildren" style="display:none;"></div>
              <video>
                <source src="${videoUrl}" type="video/mp4" />
                <a href="${videoUrl}">lecture.mp4</a>
              </video>
            </div>
          </li>
        </main></body></html>
      `)
      const beforeScriptsDocument = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-50" class="activity folder modtype_folder">
            <div class="instancename">Media folder</div>
            <div class="filemanager">
              <video>
                <source src="${videoUrl}" type="video/mp4" />
                <a href="${videoUrl}">lecture.mp4</a>
              </video>
              <a href="${closedFileUrl}">notes.pdf</a>
            </div>
          </li>
        </main></body></html>
      `)

      const fetchDocument = vi.fn(async () => beforeScriptsDocument)
      const options = { ...defaultExtensionOptions, includeVideo: true }
      const page = new TestPage(courseLink, liveDocument, options)
      await page.scan({
        ...createMemoryPageStorage({ options }),
        fetchDocument,
      })

      expect(fetchDocument).toHaveBeenCalledOnce()
      expect(page.resources.map((resource) => [resource.href, resource.resourceIndex])).toEqual([
        [videoUrl, 1],
        [closedFileUrl, 2],
      ])
    })

    it("does not duplicate a closed-folder video when the live player has only source and the original HTML adds a fallback link", async () => {
      const videoUrl = `${origin}/pluginfile.php/10/mod_folder/content/0/lecture.mp4`
      const closedFileUrl = `${origin}/pluginfile.php/10/mod_folder/content/0/Extra/notes.pdf`
      const liveDocument = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-51" class="activity folder modtype_folder">
            <div class="instancename">Media folder</div>
            <div class="filemanager">
              <table class="ygtvtable ygtvdepth1 ygtv-collapsed"><tbody><tr>
                <td class="ygtvcell ygtvtp"><a href="#" class="ygtvspacer">&nbsp;</a></td>
                <td class="ygtvcell ygtvcontent"><span class="fp-filename">Extra</span></td>
              </tr></tbody></table>
              <div class="ygtvchildren" style="display:none;"></div>
              <video>
                <source src="${videoUrl}" type="video/mp4" />
              </video>
            </div>
          </li>
        </main></body></html>
      `)
      const beforeScriptsDocument = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-51" class="activity folder modtype_folder">
            <div class="instancename">Media folder</div>
            <div class="filemanager">
              <video>
                <source src="${videoUrl}" type="video/mp4" />
                <a href="${videoUrl}">lecture.mp4</a>
              </video>
              <a href="${closedFileUrl}">notes.pdf</a>
            </div>
          </li>
        </main></body></html>
      `)

      const fetchDocument = vi.fn(async () => beforeScriptsDocument)
      const options = { ...defaultExtensionOptions, includeVideo: true }
      const page = new TestPage(courseLink, liveDocument, options)
      await page.scan({
        ...createMemoryPageStorage({ options }),
        fetchDocument,
      })

      expect(fetchDocument).toHaveBeenCalledOnce()
      expect(page.resources.map((resource) => [resource.href, resource.resourceIndex])).toEqual([
        [videoUrl, 1],
        [closedFileUrl, 2],
      ])
    })

    it.each([
      ["succeeds", true],
      ["fails", false],
    ])(
      "reconciles inline folder files without duplicates or loss when Moodle redraws child nodes while loading closed subfolders and fetch %s",
      async (_label, fetchSucceeds) => {
        const visibleFileUrl = `${origin}/pluginfile.php/10/mod_folder/content/0/visible.pdf`
        const closedFileUrl = `${origin}/pluginfile.php/10/mod_folder/content/0/Extra/hidden.pdf`
        const liveDocument = parseDocument(`
          <html><body><main id="region-main">
            <li id="module-52" class="activity folder modtype_folder">
              <div class="instancename">Redrawn folder</div>
              <div class="filemanager">
                <a href="${visibleFileUrl}">visible.pdf</a>
              </div>
            </li>
          </main></body></html>
        `)
        const beforeScriptsDocument = parseDocument(`
          <html><body><main id="region-main">
            <li id="module-52" class="activity folder modtype_folder">
              <div class="instancename">Redrawn folder</div>
              <div class="filemanager">
                <a href="${visibleFileUrl}">visible.pdf</a>
                <a href="${closedFileUrl}">hidden.pdf</a>
              </div>
            </li>
          </main></body></html>
        `)

        const fetchDocument = vi.fn(async () => {
          // Simulate Moodle opening the subfolder and replacing the folder's child DOM nodes mid-scan
          const fileManager = liveDocument.querySelector("#module-52 .filemanager")!
          fileManager.innerHTML = `
            <a href="${visibleFileUrl}">visible.pdf</a>
            <a href="${closedFileUrl}">hidden.pdf</a>
          `
          if (!fetchSucceeds) {
            throw new TypeError("Failed to fetch")
          }
          return beforeScriptsDocument
        })
        const options = { ...defaultExtensionOptions }
        const memoryStorage = createMemoryPageStorage({ options })
        const page = new TestPage(courseLink, liveDocument, options)
        await page.scan({
          ...memoryStorage,
          getOptions: async () => {
            // Introduce the closed subfolder after preloading so addFolderFiles triggers the mid-scan fetch
            const fileManager = liveDocument.querySelector("#module-52 .filemanager")!
            fileManager.innerHTML = `
              <table class="ygtvtable ygtvdepth1 ygtv-collapsed"><tbody><tr>
                <td class="ygtvcell ygtvtp"><a href="#" class="ygtvspacer">&nbsp;</a></td>
                <td class="ygtvcell ygtvcontent"><span class="fp-filename">Extra</span></td>
              </tr></tbody></table>
              <div class="ygtvchildren" style="display:none;"></div>
              <a href="${visibleFileUrl}">visible.pdf</a>
            `
            return memoryStorage.getOptions()
          },
          fetchDocument,
        })

        expect(fetchDocument).toHaveBeenCalledOnce()
        expect(page.resources.map((resource) => [resource.href, resource.resourceIndex])).toEqual([
          [visibleFileUrl, 1],
          [closedFileUrl, 2],
        ])
      }
    )

    it("keeps both links when a failed subfolder fetch prepends a duplicate href ahead of a surviving anchor", async () => {
      const sharedUrl = `${origin}/pluginfile.php/10/mod_folder/content/0/shared.pdf`
      const liveDocument = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-53" class="activity folder modtype_folder">
            <div class="instancename">Folder</div>
            <div class="filemanager">
              <a href="${sharedUrl}">shared.pdf</a>
            </div>
          </li>
        </main></body></html>
      `)

      const fetchDocument = vi.fn(async () => {
        const fileManager = liveDocument.querySelector("#module-53 .filemanager")!
        const prependedAnchor = liveDocument.createElement("a")
        prependedAnchor.setAttribute("href", sharedUrl)
        prependedAnchor.textContent = "shared.pdf"
        fileManager.insertBefore(prependedAnchor, fileManager.firstChild)
        throw new TypeError("Failed to fetch")
      })
      const options = { ...defaultExtensionOptions }
      const memoryStorage = createMemoryPageStorage({ options })
      const page = new TestPage(courseLink, liveDocument, options)
      await page.scan({
        ...memoryStorage,
        getOptions: async () => {
          const fileManager = liveDocument.querySelector("#module-53 .filemanager")!
          const closedTree = liveDocument.createElement("div")
          closedTree.innerHTML = `
            <table class="ygtvtable ygtvdepth1 ygtv-collapsed"><tbody><tr>
              <td class="ygtvcell ygtvtp"><a href="#" class="ygtvspacer">&nbsp;</a></td>
              <td class="ygtvcell ygtvcontent"><span class="fp-filename">Extra</span></td>
            </tr></tbody></table>
            <div class="ygtvchildren" style="display:none;"></div>
          `
          fileManager.appendChild(closedTree)
          return memoryStorage.getOptions()
        },
        fetchDocument,
      })

      expect(fetchDocument).toHaveBeenCalledOnce()
      expect(page.resources.map((resource) => [resource.href, resource.resourceIndex])).toEqual([
        [sharedUrl, 1],
        [sharedUrl, 2],
      ])
    })

    it("lists a linked image once when an anchor wraps an img with the same pluginfile href", async () => {
      const linkedImage = `${origin}/pluginfile.php/10/mod_label/intro/diagram.png`
      const thumbnail = `${origin}/pluginfile.php/10/mod_label/intro/thumb.png`
      const document = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-60" class="activity modtype_label">
            <a href="${linkedImage}"><img src="${linkedImage}" alt="Diagram" /></a>
            <a href="${linkedImage}"><img src="${linkedImage}" alt="Diagram copy" /></a>
            <a href="${linkedImage}"><img src="${thumbnail}" alt="Thumbnail" /></a>
          </li>
        </main></body></html>
      `)

      const options = { ...defaultExtensionOptions, includeImage: true }
      const page = new TestPage(courseLink, document, options)
      await page.scan(createMemoryPageStorage({ options }))

      expect(page.resources.map((resource) => [resource.href, resource.resourceIndex])).toEqual([
        [linkedImage, 1],
        [linkedImage, 2],
        [linkedImage, 3],
        [thumbnail, 4],
      ])
    })

    it("does not consume closed-folder reconciliation counts on anchor-wrapped duplicate images", async () => {
      const imageUrl = `${origin}/pluginfile.php/10/mod_folder/content/0/diagram.png`
      const liveDocument = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-61" class="activity folder modtype_folder">
            <div class="instancename">Images folder</div>
            <div class="filemanager">
              <table class="ygtvtable ygtvdepth1 ygtv-collapsed"><tbody><tr>
                <td class="ygtvcell ygtvtp"><a href="#" class="ygtvspacer">&nbsp;</a></td>
                <td class="ygtvcell ygtvcontent"><span class="fp-filename">Extra</span></td>
              </tr></tbody></table>
              <div class="ygtvchildren" style="display:none;"></div>
              <a href="${imageUrl}"><img src="${imageUrl}" alt="Linked" /></a>
              <img src="${imageUrl}" alt="Standalone" />
            </div>
          </li>
        </main></body></html>
      `)
      const beforeScriptsDocument = parseDocument(`
        <html><body><main id="region-main">
          <li id="module-61" class="activity folder modtype_folder">
            <div class="instancename">Images folder</div>
            <div class="filemanager">
              <a href="${imageUrl}"><img src="${imageUrl}" alt="Linked" /></a>
              <img src="${imageUrl}" alt="Standalone" />
            </div>
          </li>
        </main></body></html>
      `)

      const fetchDocument = vi.fn(async () => beforeScriptsDocument)
      const options = { ...defaultExtensionOptions, includeImage: true }
      const page = new TestPage(courseLink, liveDocument, options)
      await page.scan({
        ...createMemoryPageStorage({ options }),
        fetchDocument,
      })

      expect(fetchDocument).toHaveBeenCalledOnce()
      expect(page.resources.map((resource) => [resource.href, resource.resourceIndex])).toEqual([
        [imageUrl, 1],
        [imageUrl, 2],
      ])
    })
  })
})

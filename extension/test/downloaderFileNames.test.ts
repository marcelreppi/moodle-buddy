import { afterEach, describe, expect, it, vi } from "vitest"

import { sendLog } from "../src/background-scripts/tracker"
import type { ExtensionOptions, Resource } from "../src/types"
import {
  MOODLE,
  chromeDownloadMock,
  downloadedFileNames,
  fileResource,
  folderResource,
  htmlPage,
  lastProgress,
  mockFetch,
  pluginFile,
  settle,
  startDownload,
  waitForDownloads,
} from "./support"

const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0"
const CHROME_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"

function useBrowser(userAgent: string) {
  vi.stubGlobal("navigator", { userAgent })
}

afterEach(() => {
  vi.stubGlobal("navigator", { userAgent: "Vitest" })
})

async function expectFileNames(
  resources: Resource[],
  options: Partial<ExtensionOptions>,
  expected: string[],
  course: { name?: string; shortcut?: string } = {}
) {
  startDownload(resources, options, course)
  await waitForDownloads(expected.length)
  expect(downloadedFileNames()).toEqual(expected)
}

describe("File names that the browser rejects", () => {
  const cases: [string, string, string][] = [
    ["zero-width space", "\u200bWeek 1.pdf", "Week 1.pdf"],
    ["zero-width space inside", "Week\u200b 1 \u200d.pdf", "Week 1 .pdf"],
    ["leading space", " Intro.pdf", "Intro.pdf"],
    ["leading space after a removed character", ": Intro.pdf", "Intro.pdf"],
    ["leading dots", "...more.pdf", "more.pdf"],
    ["tilde at the start", "~draft.pdf", "_draft.pdf"],
    ["tilde at the end", "notes.txt~", "notes.txt_"],
    ["leading non-breaking space", "\u00a0Intro.pdf", "Intro.pdf"],
    ["shortcut file", "Course website.url", "Course website.url.download"],
    ["thumbnail cache", "Thumbs.db", "_Thumbs.db"],
    ["only illegal characters", "???", "Unknown File"],
  ]

  it.each(cases)("%s", async (_title, name, expected) => {
    await expectFileNames([pluginFile({ name })], {}, [`Physics/${expected}`])
  })

  it("cleans every folder of the path", async () => {
    await expectFileNames(
      [pluginFile({ section: "\u200b Week 1", partOfFolder: "~ Slides \u200b" })],
      { folderStructure: "CourseSectionFile", saveToMoodleFolder: true },
      ["Moodle/Physics/Week 1/_ Slides/lecture.pdf"],
      { name: "\ufeffPhysics" }
    )
  })

  it("keeps a name with a prefix that makes it acceptable", async () => {
    await expectFileNames(
      [pluginFile({ name: " Intro.pdf" })],
      { prependFileIndexToFileName: true },
      ["Physics/001_ Intro.pdf"]
    )
  })

  it("does not save a file without a name as its folder", async () => {
    await expectFileNames([pluginFile({ name: "CON" })], {}, ["Physics/Unknown File"])
  })

  it("keeps the type of a file whose Moodle name is reserved", async () => {
    mockFetch({
      [fileResource().href]: {
        url: `${MOODLE}/pluginfile.php/21/mod_resource/content/1/handout.pdf`,
        contentType: "application/pdf",
      },
    })

    await expectFileNames([fileResource({ name: "AUX" })], {}, ["Physics/_.pdf"])
  })

  it("replaces every folder placeholder", async () => {
    await expectFileNames([pluginFile({ name: "a{slash}b{slash}c.pdf" })], {}, [
      "Physics/a/b/c.pdf",
    ])
  })

  it("applies the rules of Firefox in Firefox", async () => {
    useBrowser(FIREFOX)

    await expectFileNames(
      [pluginFile({ name: "~$Lecture\u00a01.docx" })],
      {},
      ["Cours 1  Intro/~$Lecture 1.docx"],
      { name: "Cours 1\u202f: Intro" }
    )
  })

  it("keeps names in Chrome that only Firefox rejects", async () => {
    await expectFileNames(
      [pluginFile({ name: "Lecture\u00a01.docx" })],
      {},
      ["Cours 1\u202f Intro/Lecture\u00a01.docx"],
      { name: "Cours 1\u202f: Intro" }
    )
  })

  it("applies the rules of Windows on Windows", async () => {
    useBrowser(CHROME_WINDOWS)

    await expectFileNames([pluginFile({ name: "HW~1.pdf" })], {}, ["Physics/HW_1.pdf"])
  })
})

describe("Names that are too long", () => {
  const longName = `Lecture ${"long title ".repeat(30)}end`

  it("keeps the extension of a long file name", async () => {
    await expectFileNames([pluginFile({ name: `${longName}.pdf` })], {}, [
      `Physics/${`${longName}`.slice(0, 251)}.pdf`,
    ])
  })

  it("keeps the type of a file with a long Moodle name", async () => {
    mockFetch({
      [fileResource().href]: {
        url: `${MOODLE}/pluginfile.php/21/mod_resource/content/1/handout.pdf`,
        contentType: "application/pdf",
      },
    })

    await expectFileNames([fileResource({ name: longName })], {}, [
      `Physics/${longName.slice(0, 251)}.pdf`,
    ])
  })

  it("keeps the file names in a folder with a long name", async () => {
    mockFetch({
      [folderResource().href]: {
        body: htmlPage(
          `<a href="${MOODLE}/pluginfile.php/41/mod_folder/content/2/sheet%201.pdf">sheet 1.pdf</a>`
        ),
      },
    })

    await expectFileNames([folderResource({ name: longName })], {}, [
      `Physics/${longName.slice(0, 255).trimEnd()}/sheet 1.pdf`,
    ])
  })

  it("shortens a name that is too long because of its prefixes", async () => {
    const name = `${"a".repeat(240)}.pdf`

    await expectFileNames(
      [pluginFile({ name })],
      { prependSectionToFileName: true, prependFileIndexToFileName: true },
      [`Physics/Oscillations_001_${"a".repeat(234)}.pdf`]
    )
  })

  it("does not change a long name that fits", async () => {
    const name = `${"a".repeat(251)}.pdf`
    const section = "s".repeat(255)

    await expectFileNames(
      [pluginFile({ name, section })],
      { folderStructure: "CourseSectionFile" },
      [`Physics/${section}/${name}`]
    )
  })
})

describe("A file name that the browser still rejects", () => {
  const resource = pluginFile({ name: "a~b notes.pdf" })

  it.each([
    "Invalid filename",
    "filename must not contain illegal characters",
    "An unexpected error occurred",
  ])("is downloaded under a plain name after %j", async (errorMessage) => {
    chromeDownloadMock.mockRejectedValueOnce(new Error(errorMessage))

    startDownload([resource])

    await waitForDownloads(2)
    await settle()
    expect(downloadedFileNames()).toEqual(["Physics/a~b notes.pdf", "Physics/a_b notes.pdf"])
    expect(lastProgress()).toMatchObject({ isDone: false, total: 1, errors: 0 })
    // The rejected name is still reported, so that the rule behind it can be found
    expect(sendLog).toHaveBeenCalledOnce()
    expect(sendLog).toHaveBeenCalledWith({
      errorMessage,
      url: resource.href,
      fileName: "Physics/a~b notes.pdf",
    })
  })

  it("counts as failed when the plain name is rejected as well", async () => {
    chromeDownloadMock.mockRejectedValue(new Error("Invalid filename"))

    startDownload([resource])

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, total: 0, errors: 1 })
    })
    expect(chromeDownloadMock).toHaveBeenCalledTimes(2)
    expect(sendLog).toHaveBeenCalledTimes(2)
  })

  it("is not tried again when the name is not the reason", async () => {
    chromeDownloadMock.mockRejectedValue(new Error("Invalid URL"))

    startDownload([resource])

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, total: 0, errors: 1 })
    })
    expect(chromeDownloadMock).toHaveBeenCalledTimes(1)
  })

  it("is not tried again when there is no plainer name", async () => {
    chromeDownloadMock.mockRejectedValue(new Error("Invalid filename"))

    startDownload([pluginFile()])

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, total: 0, errors: 1 })
    })
    expect(chromeDownloadMock).toHaveBeenCalledTimes(1)
  })
})

import { parseHTML } from "linkedom"
import { describe, expect, it } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { ExtensionOptions } from "types"
import ActivityPage from "../ActivityPage"
import FolderPage from "../FolderPage"
import { createActivityPage } from "../createActivityPage"
import { createMemoryPageStorage } from "../../tracking/tests/memoryPageStorage"

const SITE = "https://moodle.example.edu"
const FOLDER_LINK = `${SITE}/mod/folder/view.php?id=42`
const FOLDER_PAGE_BODY_ID = "page-mod-folder-view"
const FOLDER_NAME = "Lab materials"
const FOLDER_FILES = `${SITE}/pluginfile.php/26/mod_folder/content/0`
const LAB_SHEET = `${FOLDER_FILES}/lab-1.pdf?forcedownload=1`
const SOLUTION = `${FOLDER_FILES}/Solutions/Week%201/solution-1.pdf?forcedownload=1`
const DESCRIPTION_FILE = `${SITE}/pluginfile.php/26/mod_folder/intro/safety-rules.pdf`
const DESCRIPTION_IMAGE = `${SITE}/pluginfile.php/26/mod_folder/intro/lab.png`

const DOWNLOAD_BUTTON = `
  <form method="get" action="${SITE}/mod/folder/download_folder.php">
    <input type="hidden" name="id" value="42" />
    <button type="submit">Download folder</button>
  </form>
`

// Moodle 3.9 to 4.2 and the Classic theme link the neighbours of the activity in the main region
const ACTIVITY_NAVIGATION = `
  <div class="activity-navigation">
    <a id="prev-activity-link" href="${SITE}/mod/resource/view.php?id=10&forceview=1">Dataset</a>
    <a id="next-activity-link" href="${SITE}/mod/folder/view.php?id=43&forceview=1">More</a>
    <a href="${SITE}/mod/url/view.php?id=14&forceview=1">Course website</a>
    <a href="${SITE}/mod/assign/view.php?id=17&forceview=1">Essay</a>
  </div>
`

function fileTree(fileLinks: string[]): string {
  const items = fileLinks.map((href) => `<li><a href="${href}">file</a></li>`).join("")
  return `<div class="foldertree"><ul><li><ul>${items}</ul></li></ul></div>`
}

function folderDocument(mainRegion: string): Document {
  const { document } = parseHTML(`
    <html>
      <body id="${FOLDER_PAGE_BODY_ID}">
        <div id="region-main">
          <h2>${FOLDER_NAME}</h2>
          ${mainRegion}
          ${ACTIVITY_NAVIGATION}
        </div>
      </body>
    </html>
  `)
  return document as unknown as Document
}

async function scanFolder(mainRegion: string, options: Partial<ExtensionOptions> = {}) {
  const allOptions = { ...defaultExtensionOptions, ...options }
  const folder = createActivityPage(FOLDER_LINK, folderDocument(mainRegion), allOptions)
  const storage = createMemoryPageStorage({ options: allOptions })
  await folder.scan(storage)
  return { folder, storage }
}

describe("createActivityPage", () => {
  it("reads a folder page as a folder, by the id of the body or by the address", () => {
    const { document: pageWithoutBodyId } = parseHTML("<html><body></body></html>")
    expect(
      createActivityPage(FOLDER_LINK, folderDocument(""), defaultExtensionOptions)
    ).toBeInstanceOf(FolderPage)
    expect(
      createActivityPage(
        FOLDER_LINK,
        pageWithoutBodyId as unknown as Document,
        defaultExtensionOptions
      )
    ).toBeInstanceOf(FolderPage)
  })

  it("reads every other activity page as before", () => {
    const { document } = parseHTML('<html><body id="page-mod-assign-view"></body></html>')
    const activity = createActivityPage(
      `${SITE}/mod/assign/view.php?id=8`,
      document as unknown as Document,
      defaultExtensionOptions
    )
    expect(activity).toBeInstanceOf(ActivityPage)
    expect(activity).not.toBeInstanceOf(FolderPage)
  })
})

describe("FolderPage", () => {
  it("lists the files of the folder with the subfolders they are in", async () => {
    const { folder } = await scanFolder(DOWNLOAD_BUTTON + fileTree([SOLUTION, LAB_SHEET]))

    expect(folder.resources).toEqual([
      expect.objectContaining({
        href: SOLUTION,
        name: "solution-1.pdf",
        type: "pluginfile",
        partOfFolder: FOLDER_NAME,
        subfolders: ["Solutions", "Week 1"],
        resourceIndex: 1,
      }),
      expect.objectContaining({
        href: LAB_SHEET,
        name: "lab-1.pdf",
        type: "pluginfile",
        partOfFolder: FOLDER_NAME,
        resourceIndex: 2,
      }),
    ])
    expect(folder.resources[1].subfolders).toBeUndefined()
    expect(folder.activities).toEqual([])
  })

  it("does not take the links to the previous and next activity for files", async () => {
    const { folder } = await scanFolder(fileTree([LAB_SHEET]))

    expect(folder.resources.map((resource) => resource.href)).toEqual([LAB_SHEET])
  })

  it("does not offer the archive next to the files it contains", async () => {
    const { folder } = await scanFolder(DOWNLOAD_BUTTON + fileTree([LAB_SHEET]), {
      downloadFolderAsZip: true,
    })

    expect(folder.resources.map((resource) => resource.type)).toEqual(["pluginfile"])
  })

  it("lists the same files when Moodle does not offer the folder as an archive", async () => {
    const withButton = await scanFolder(DOWNLOAD_BUTTON + fileTree([SOLUTION, LAB_SHEET]))
    const withoutButton = await scanFolder(fileTree([SOLUTION, LAB_SHEET]))

    expect(withoutButton.folder.resources).toEqual(withButton.folder.resources)
  })

  it("lists a file only once when the page links it twice", async () => {
    const { folder } = await scanFolder(fileTree([LAB_SHEET, LAB_SHEET]))

    expect(folder.resources.map((resource) => resource.href)).toEqual([LAB_SHEET])
  })

  it("finds nothing in an empty folder", async () => {
    const { folder, storage } = await scanFolder(DOWNLOAD_BUTTON + fileTree([]))

    expect(folder.resources).toEqual([])
    expect(folder.getNumberOfUpdates()).toBe(0)
    expect(Object.keys(storage.courseData)).toEqual([FOLDER_LINK])
  })

  it("puts the files of the description into the folder as well", async () => {
    const description = `
      <div id="intro">
        <a href="${DESCRIPTION_FILE}">Safety rules</a>
        <img src="${DESCRIPTION_IMAGE}" alt="" />
      </div>
    `
    const { folder } = await scanFolder(description + fileTree([LAB_SHEET]), {
      includeImage: true,
    })

    expect(
      folder.resources.map(({ href, partOfFolder, subfolders }) => ({
        href,
        partOfFolder,
        subfolders,
      }))
    ).toEqual([
      { href: DESCRIPTION_FILE, partOfFolder: FOLDER_NAME, subfolders: undefined },
      { href: LAB_SHEET, partOfFolder: FOLDER_NAME, subfolders: undefined },
      { href: DESCRIPTION_IMAGE, partOfFolder: FOLDER_NAME, subfolders: undefined },
    ])
  })

  it("leaves images out unless the user wants them", async () => {
    const { folder } = await scanFolder(`<img src="${DESCRIPTION_IMAGE}" alt="" />`, {
      includeImage: false,
    })

    expect(folder.resources).toEqual([])
  })

  it("reports a file that was added to the folder since the last visit", async () => {
    const options = { ...defaultExtensionOptions }
    const storage = createMemoryPageStorage({ options })

    const firstVisit = createActivityPage(
      FOLDER_LINK,
      folderDocument(fileTree([LAB_SHEET])),
      options
    )
    await firstVisit.scan(storage)
    expect(firstVisit.getNumberOfUpdates()).toBe(0)

    const secondVisit = createActivityPage(
      FOLDER_LINK,
      folderDocument(fileTree([LAB_SHEET, SOLUTION])),
      options
    )
    await secondVisit.scan(storage)

    expect(secondVisit.resources.map((resource) => [resource.href, resource.isNew])).toEqual([
      [LAB_SHEET, false],
      [SOLUTION, true],
    ])
    expect(secondVisit.getNumberOfUpdates()).toBe(1)

    await secondVisit.updateStoredResources([secondVisit.resources[1]], storage)
    await secondVisit.scan(storage)
    expect(secondVisit.getNumberOfUpdates()).toBe(0)
  })

  it("does not store anything for a page without a main region, such as a login page", async () => {
    const { document } = parseHTML(`<html><body id="${FOLDER_PAGE_BODY_ID}"></body></html>`)
    const folder = createActivityPage(
      FOLDER_LINK,
      document as unknown as Document,
      defaultExtensionOptions
    )
    const storage = createMemoryPageStorage({ options: defaultExtensionOptions })
    await folder.scan(storage)

    expect(folder.resources).toEqual([])
    expect(storage.courseData).toEqual({})
  })
})

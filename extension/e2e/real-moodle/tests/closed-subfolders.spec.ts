import type { Page } from "@playwright/test"

import { COMMANDS } from "../../../src/shared/constants"
import { seededModule } from "../../../test/moodle-matrix/seed"
import type { Extension } from "../../support/extension"
import { expectSaved, type ExpectedDownloads } from "../support/downloads"
import { expect, test, versionNumber } from "../support/realMoodle"
import { courseFolder, seededBytes } from "../support/seeded"

const FOLDER_TREE = ".filemanager"
const FILE_IN_FOLDER = `${FOLDER_TREE} a[href*="/mod_folder/content/"]`
const TREE_ENTRY = ".ygtvitem"
const FIRST_VERSION_WITHOUT_TREE_SCRIPT = 502

/**
 * The seeded folders open all of their subfolders. This draws them again with Moodle's own
 * script, the way it does when a teacher switches "Show subfolders expanded" off.
 */
async function closeSubfolders(page: Page): Promise<void> {
  const undrawnTree = page.locator(FOLDER_TREE).filter({ hasNot: page.locator(TREE_ENTRY) })
  await expect(undrawnTree).toHaveCount(0)
  await page.evaluate(async (folderTree) => {
    const response = await fetch(location.href)
    const pageAsSent = new DOMParser().parseFromString(await response.text(), "text/html")
    const { M, Y, require } = window as any
    const drawTree = (id: string) =>
      new Promise<void>((resolve) => {
        // Moodle 4.3 moved the script into a module
        if (M.mod_folder) {
          M.mod_folder.init_tree(Y, id, false)
          resolve()
        } else {
          require(["mod_folder/folder"], (folder: any) => {
            folder.initTree(id, "")
            resolve()
          })
        }
      })
    for (const tree of Array.from(document.querySelectorAll(folderTree))) {
      tree.innerHTML = pageAsSent.getElementById(tree.id)?.innerHTML ?? ""
      await drawTree(tree.id)
    }
  }, FOLDER_TREE)
}

async function scanAgain(
  extension: Extension,
  page: Page,
  scriptName: "coursePage" | "folderPage"
): Promise<void> {
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  const tabId = await extension.getTabId(page)
  const scanCountBefore = (await extension.messages(COMMANDS.SCAN_RESULT)).length
  await popup.page.evaluate(
    ({ id, file }) =>
      chrome.scripting.executeScript({
        target: { tabId: id },
        files: [file],
      }),
    { id: tabId, file: `content-scripts/${scriptName}.js` }
  )
  await expect
    .poll(async () => (await extension.messages(COMMANDS.SCAN_RESULT)).length)
    .toBeGreaterThan(scanCountBefore)
  await popup.page.close()
}

const FOLDERS = [
  { key: "folder-page", place: "its own page" },
  { key: "folder-inline", place: "the course page" },
]

for (const { key, place } of FOLDERS) {
  test(`saves the files in closed subfolders of a folder on ${place}`, async ({
    student,
    extension,
    realMoodle,
  }) => {
    test.skip(
      versionNumber(realMoodle.version) >= FIRST_VERSION_WITHOUT_TREE_SCRIPT,
      "Newer versions only hide the files of a closed subfolder"
    )
    const { def, module } = seededModule(realMoodle.manifest, "topics", key)
    const files = def.files ?? []
    const filesAtTheTop = files.filter((file) => file.path === "/")
    const expected: ExpectedDownloads = {}
    for (const file of files) {
      const path = `${courseFolder("topics")}/${def.name}${file.path ?? "/"}${file.name}`
      expected[path] = seededBytes(file.name)
    }

    await extension.setOptions({ downloadFolderAsZip: false })
    const isOnCoursePage = def.display === "inline"
    const page = isOnCoursePage
      ? await student.openCourse("topics")
      : await student.open(`/mod/folder/view.php?id=${module.cmid}`)
    await closeSubfolders(page)
    await expect(page.locator(FILE_IN_FOLDER)).toHaveCount(filesAtTheTop.length)
    const pageScript = isOnCoursePage ? "coursePage" : "folderPage"
    await scanAgain(extension, page, pageScript)

    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()
    for (const file of files) {
      await popup.selectResource(file.name)
    }
    await popup.download()

    await expectSaved(extension, expected)
  })
}

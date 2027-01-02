import { describe, expect, it } from "vitest"

import { replaceFilesWithFolderArchives } from "@shared/folderArchive"
import type { Resource } from "@types"

const SITE = "https://moodle.example.edu"
const FOLDER_NAME = "Lab materials"
const FOLDER_ARCHIVE = `${SITE}/mod/folder/download_folder.php?id=42`
const FOLDER_FILES = `${SITE}/pluginfile.php/26/mod_folder/content/0`

function file(name: string, details: Partial<Resource> = {}): Resource {
  return {
    href: `${FOLDER_FILES}/${name}`,
    name,
    type: "pluginfile",
    section: "Week 1",
    sectionIndex: 2,
    resourceIndex: 1,
    partOfFolder: FOLDER_NAME,
    isNew: false,
    isUpdated: false,
    ...details,
  }
}

const LAB_SHEET = file("lab-1.pdf", { folderArchiveURL: FOLDER_ARCHIVE, resourceIndex: 1 })
const SOLUTION = file("solution-1.pdf", { folderArchiveURL: FOLDER_ARCHIVE, resourceIndex: 2 })
const SAFETY_RULES = file("safety-rules.pdf", { resourceIndex: 3 })
const LISTED = [LAB_SHEET, SOLUTION, SAFETY_RULES]

describe("replaceFilesWithFolderArchives", () => {
  it("downloads the ZIP file once in place of the files when all of them are selected", () => {
    expect(replaceFilesWithFolderArchives(LISTED, [LAB_SHEET, SOLUTION])).toEqual([
      {
        href: FOLDER_ARCHIVE,
        name: FOLDER_NAME,
        type: "folder",
        isInline: true,
        section: "Week 1",
        sectionIndex: 2,
        resourceIndex: 1,
        isNew: false,
        isUpdated: false,
      },
    ])
  })

  it("keeps a selected file that is not in the ZIP file next to it", () => {
    const resourcesToDownload = replaceFilesWithFolderArchives(LISTED, LISTED)

    expect(resourcesToDownload.map((resource) => resource.href)).toEqual([
      FOLDER_ARCHIVE,
      SAFETY_RULES.href,
    ])
  })

  it("downloads the files one by one when only some of the folder are selected", () => {
    expect(replaceFilesWithFolderArchives(LISTED, [SOLUTION, SAFETY_RULES])).toEqual([
      SOLUTION,
      SAFETY_RULES,
    ])
  })

  it("downloads the files one by one when the folder has no ZIP file", () => {
    const filesWithoutArchive = [file("lab-1.pdf"), file("solution-1.pdf")]

    expect(replaceFilesWithFolderArchives(filesWithoutArchive, filesWithoutArchive)).toEqual(
      filesWithoutArchive
    )
  })

  it("recognises a selected file that is a copy of the listed one", () => {
    const selectedCopies = [
      { ...LAB_SHEET, selected: true },
      { ...SOLUTION, selected: true },
    ]

    expect(
      replaceFilesWithFolderArchives(LISTED, selectedCopies).map((resource) => resource.href)
    ).toEqual([FOLDER_ARCHIVE])
  })

  it("does not replace a partly selected folder when the unselected file shares an href with a selected file outside the folder", () => {
    const externalCopy = file("lab-1.pdf", {
      partOfFolder: "",
      folderArchiveURL: undefined,
      resourceIndex: 3,
    })
    const listedWithDuplicateHref = [LAB_SHEET, SOLUTION, externalCopy]
    const selected = [
      { ...SOLUTION, selected: true },
      { ...externalCopy, selected: true },
    ]

    expect(replaceFilesWithFolderArchives(listedWithDuplicateHref, selected)).toEqual(selected)
  })
})

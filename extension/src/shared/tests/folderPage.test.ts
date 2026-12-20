import { describe, expect, it } from "vitest"

import {
  isFolderPageAddress,
  isFolderPageBodyId,
  parseSubfoldersFromFolderFileURL,
} from "@shared/folderPage"

const SITE = "https://moodle.example.edu/mymoodle"
const FOLDER_FILES = `${SITE}/pluginfile.php/31/mod_folder/content/4`

describe("isFolderPageBodyId", () => {
  it("accepts the page of a folder only", () => {
    expect(isFolderPageBodyId("page-mod-folder-view")).toBe(true)
    expect(isFolderPageBodyId("page-mod-folder-edit")).toBe(false)
    expect(isFolderPageBodyId("page-mod-assign-view")).toBe(false)
    expect(isFolderPageBodyId("")).toBe(false)
  })
})

describe("isFolderPageAddress", () => {
  it("accepts the page of a folder with any query and anchor", () => {
    expect(isFolderPageAddress(`${SITE}/mod/folder/view.php?id=7`)).toBe(true)
    expect(isFolderPageAddress(`${SITE}/mod/folder/view.php?id=7&forceview=1#maincontent`)).toBe(
      true
    )
    expect(isFolderPageAddress(`${SITE}/mod/folder/view.php`)).toBe(true)
  })

  it("rejects the archive, other scripts and addresses that only mention the page", () => {
    expect(isFolderPageAddress(`${SITE}/mod/folder/download_folder.php?id=7`)).toBe(false)
    expect(isFolderPageAddress(`${SITE}/mod/folder/edit.php?id=7`)).toBe(false)
    expect(isFolderPageAddress(`${SITE}/mod/assign/view.php?id=7`)).toBe(false)
    expect(isFolderPageAddress(`${SITE}/login/index.php?wantsurl=/mod/folder/view.php`)).toBe(false)
  })
})

describe("parseSubfoldersFromFolderFileURL", () => {
  it("has no subfolders for a file at the top of the folder", () => {
    expect(parseSubfoldersFromFolderFileURL(`${FOLDER_FILES}/lab-1.pdf?forcedownload=1`)).toEqual(
      []
    )
  })

  it("lists nested subfolders from the outermost to the innermost", () => {
    expect(
      parseSubfoldersFromFolderFileURL(`${FOLDER_FILES}/Week%201/Solutions/solution-1.pdf`)
    ).toEqual(["Week 1", "Solutions"])
  })

  it("decodes names and leaves a name that cannot be decoded as it is", () => {
    expect(
      parseSubfoldersFromFolderFileURL(`${FOLDER_FILES}/L%C3%B6sungen/100%/notes.txt#page=2`)
    ).toEqual(["Lösungen", "100%"])
  })

  it("does not read subfolders into the slashes of a query", () => {
    expect(
      parseSubfoldersFromFolderFileURL(`${FOLDER_FILES}/lab-1.pdf?return=/mod/folder/view.php`)
    ).toEqual([])
  })

  it("has no subfolders for files that are not the content of a folder", () => {
    expect(
      parseSubfoldersFromFolderFileURL(`${SITE}/pluginfile.php/31/mod_folder/intro/pics/map.png`)
    ).toEqual([])
    expect(
      parseSubfoldersFromFolderFileURL(`${SITE}/pluginfile.php/9/mod_assign/intro/a/brief.pdf`)
    ).toEqual([])
    expect(parseSubfoldersFromFolderFileURL("")).toEqual([])
  })
})

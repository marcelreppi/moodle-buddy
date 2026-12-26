import { describe, expect, it } from "vitest"

import { isFolderFileURL, parseSubfoldersFromFolderFileURL } from "@shared/folderPage"

const SITE = "https://moodle.example.edu/mymoodle"
const FOLDER_FILES = `${SITE}/pluginfile.php/31/mod_folder/content/4`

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

describe("isFolderFileURL", () => {
  it("recognises a file of the folder, also in a subfolder and with a query", () => {
    expect(isFolderFileURL(`${FOLDER_FILES}/lab-1.pdf`)).toBe(true)
    expect(isFolderFileURL(`${FOLDER_FILES}/Week%201/solution-1.pdf?forcedownload=1`)).toBe(true)
  })

  it("does not take a file of the folder description or of another activity for one", () => {
    expect(isFolderFileURL(`${SITE}/pluginfile.php/31/mod_folder/intro/rules.pdf`)).toBe(false)
    expect(isFolderFileURL(`${SITE}/pluginfile.php/31/mod_resource/content/4/a.pdf`)).toBe(false)
  })
})

import { describe, expect, it } from "vitest"

import { getPathPreview, PathContext } from "../pathPreview"
import { buildResource } from "./testHelpers"

const NO_NAME_PARTS = {
  prependCourseShortcutToFileName: false,
  prependCourseNameToFileName: false,
  prependSectionToFileName: false,
  prependSectionIndexToFileName: false,
  prependSectionIndexToFolderName: false,
  prependFileIndexToFileName: false,
}

function buildContext(changes: Partial<PathContext> = {}): PathContext {
  return {
    courseName: "Distributed Systems",
    courseShortcut: "DS",
    fileNameOptions: NO_NAME_PARTS,
    folderOptions: {
      folderStructure: "CourseFile",
      saveToMoodleFolder: false,
      downloadFolderAsZip: true,
    },
    ...changes,
  }
}

const slides = {
  ...buildResource({ name: "Slides", section: "Week 2", sectionIndex: 3 }),
  resourceIndex: 7,
}

describe("getPathPreview", () => {
  it("puts a file into the folder of its course", () => {
    expect(getPathPreview(slides, buildContext())).toEqual({
      folders: ["Distributed Systems"],
      fileName: "Slides",
    })
  })

  it("adds the Moodle folder and the section folder when the options ask for them", () => {
    const context = buildContext({
      folderOptions: {
        folderStructure: "CourseSectionFile",
        saveToMoodleFolder: true,
        downloadFolderAsZip: true,
      },
      fileNameOptions: { ...NO_NAME_PARTS, prependSectionIndexToFolderName: true },
    })

    expect(getPathPreview(slides, context).folders).toEqual([
      "Moodle",
      "Distributed Systems",
      "03_Week 2",
    ])
  })

  it("puts the name parts in the order the downloader uses", () => {
    const everyPart = {
      prependCourseShortcutToFileName: true,
      prependCourseNameToFileName: true,
      prependSectionToFileName: true,
      prependSectionIndexToFileName: true,
      prependSectionIndexToFolderName: false,
      prependFileIndexToFileName: true,
    }

    const { fileName } = getPathPreview(slides, buildContext({ fileNameOptions: everyPart }))

    expect(fileName).toBe("DS_Distributed Systems_03_Week 2_007_Slides")
  })

  it("shows a Moodle folder as the ZIP file it becomes", () => {
    const folder = buildResource({ name: "Reading pack", type: "folder" })

    expect(getPathPreview(folder, buildContext()).fileName).toBe("Reading pack.zip")
  })

  it("uses no course folder without a folder structure", () => {
    const context = buildContext({
      folderOptions: {
        folderStructure: "None" as PathContext["folderOptions"]["folderStructure"],
        saveToMoodleFolder: false,
        downloadFolderAsZip: false,
      },
    })

    expect(getPathPreview(slides, context).folders).toEqual([])
  })
})

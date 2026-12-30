import { describe, expect, it } from "vitest"

import type { ExtensionOptions, VideoServiceResource } from "../src/types"
import {
  COURSE_LINK,
  MOODLE,
  downloadedURLs,
  expectFileNames,
  fileResource,
  folderResource,
  htmlPage,
  mockFetch,
  pluginFile,
  urlResource,
} from "./support"

// These tests pin the file names and folder structure for ordinary inputs. Users find already
// downloaded files by name, so a change in any expected value below is a breaking change.

// "No subfolders" on the options page
const NO_SUBFOLDERS = "None"

describe("Download file names: naming options", () => {
  const resource = pluginFile({ lastModified: "2026-03-03T09:05:07" })

  const cases: [string, Partial<ExtensionOptions>, string][] = [
    ["course name", { prependCourseNameToFileName: true }, "Physics/Physics_lecture.pdf"],
    [
      "section index in a section folder",
      { folderStructure: "CourseSectionFile", prependSectionIndexToFileName: true },
      "Physics/Oscillations/04_lecture.pdf",
    ],
    [
      "last modified date without update detection",
      { detectFileUpdates: false, prependLastModifiedToFileName: true },
      "Physics/lecture.pdf",
    ],
    [
      "all prefixes together",
      {
        prependCourseShortcutToFileName: true,
        prependCourseNameToFileName: true,
        prependSectionToFileName: true,
        prependSectionIndexToFileName: true,
        prependFileIndexToFileName: true,
        detectFileUpdates: true,
        prependLastModifiedToFileName: true,
      },
      "Physics/PHY_Physics_04_Oscillations_001_2026-03-03_09-05-07_lecture.pdf",
    ],
  ]

  it.each(cases)("%s", async (_title, options, expected) => {
    await expectFileNames([resource], options, [expected])
  })
})

describe("Download file names: folder structure", () => {
  const cases: [string, Partial<ExtensionOptions>, string][] = [
    [
      "no section index without section folders",
      { folderStructure: "CourseFile", prependSectionIndexToFolderName: true },
      "Physics/lecture.pdf",
    ],
    [
      "course and section folder",
      { folderStructure: "CourseSectionFile" },
      "Physics/Oscillations/lecture.pdf",
    ],
    [
      "indexed section folder",
      { folderStructure: "CourseSectionFile", prependSectionIndexToFolderName: true },
      "Physics/04_Oscillations/lecture.pdf",
    ],
    [
      "Moodle folder around the course folder",
      { folderStructure: "CourseFile", saveToMoodleFolder: true },
      "Moodle/Physics/lecture.pdf",
    ],
    [
      "all prefixes inside course and section folder",
      {
        folderStructure: "CourseSectionFile",
        prependSectionIndexToFolderName: true,
        saveToMoodleFolder: true,
        prependCourseShortcutToFileName: true,
        prependSectionToFileName: true,
        prependFileIndexToFileName: true,
      },
      "Moodle/Physics/04_Oscillations/PHY_Oscillations_001_lecture.pdf",
    ],
  ]

  it.each(cases)("%s", async (_title, options, expected) => {
    await expectFileNames([pluginFile()], options, [expected])
  })

  it("uses placeholder names for a missing course, section and shortcut", async () => {
    await expectFileNames(
      [pluginFile({ section: "" })],
      { folderStructure: "CourseSectionFile", prependCourseShortcutToFileName: true },
      ["Unknown Course/Unknown Section/Unknown Shortcut_lecture.pdf"],
      { name: "", shortcut: "" }
    )
  })
})

describe("Download file names: characters in ordinary names", () => {
  const cases: [string, string][] = [
    ["Lecture 01 - Waves (v2).pdf", "Lecture 01 - Waves (v2).pdf"],
    ["Übung 3 Lösung.pdf", "Übung 3 Lösung.pdf"],
    ["Résumé du cours n°2.pdf", "Résumé du cours n°2.pdf"],
    ["Лекция 1.pdf", "Лекция 1.pdf"],
    ["講義ノート 第1回.pdf", "講義ノート 第1回.pdf"],
    ["Notes [draft] & summary #3, part 1+2.pdf", "Notes [draft] & summary #3, part 1+2.pdf"],
    ["O'Brien’s notes — final.pdf", "O'Brien’s notes — final.pdf"],
    ["archive.tar.gz", "archive.tar.gz"],
    ["data_set-2026.v1.csv", "data_set-2026.v1.csv"],
    ["README", "README"],
    ["100% done.pdf", "100% done.pdf"],
    ["a~b lecture notes.pdf", "a~b lecture notes.pdf"],
    // Illegal characters are removed, runs of spaces are collapsed before that
    ["Week 1: Intro?.pdf", "Week 1 Intro.pdf"],
    ["Slides   with    spaces.pdf", "Slides with spaces.pdf"],
    ["a : b.pdf", "a  b.pdf"],
    ['Quote "this" <tag> a|b a*b.pdf', "Quote this tag ab ab.pdf"],
    ["back\\slash and for/ward.pdf", "backslash and forward.pdf"],
    ["tab\tand\nnewline.pdf", "tabandnewline.pdf"],
    ["trailing dots.pdf...", "trailing dots.pdf"],
    ["trailing space.pdf ", "trailing space.pdf"],
  ]

  it.each(cases)("file name %j", async (name, expected) => {
    await expectFileNames([pluginFile({ name })], {}, [`Physics/${expected}`])
  })

  it("cleans the course name, the section name and the shortcut", async () => {
    await expectFileNames(
      [pluginFile({ section: "Week 1: Intro / Basics." })],
      {
        folderStructure: "CourseSectionFile",
        prependCourseShortcutToFileName: true,
        prependSectionToFileName: true,
      },
      ["Physik Wellen  Optik/Week 1 Intro  Basics/PHY_1_WS26_Week 1 Intro  Basics_lecture.pdf"],
      { name: "Physik: Wellen / Optik?", shortcut: "PHY/1:WS26" }
    )
  })
})

describe("Download file names: resource types", () => {
  const pluginFileURL = `${MOODLE}/pluginfile.php/21/mod_resource/content/3/Lecture%2001%20%28final%29.pdf`

  it("names a file after the Moodle name and takes the type from the file URL", async () => {
    mockFetch({
      [fileResource().href]: { url: pluginFileURL, contentType: "application/pdf" },
    })

    await expectFileNames([fileResource()], {}, ["Physics/Lecture notes.pdf"])
    expect(downloadedURLs()).toEqual([pluginFileURL])
  })

  it("keeps dots in the Moodle name of a file", async () => {
    mockFetch({
      [fileResource().href]: { url: pluginFileURL, contentType: "application/pdf" },
    })

    await expectFileNames([fileResource({ name: "Chapter 1.2 Waves" })], {}, [
      "Physics/Chapter 1.2 Waves.pdf",
    ])
  })

  it("uses the name from the file URL when Moodle names are switched off", async () => {
    mockFetch({
      [fileResource().href]: { url: pluginFileURL, contentType: "application/pdf" },
    })

    await expectFileNames([fileResource()], { useMoodleFileName: false }, [
      "Physics/Lecture 01 (final).pdf",
    ])
  })

  it("downloads the file that a Moodle file page embeds", async () => {
    const imageURL = `${MOODLE}/pluginfile.php/21/mod_resource/content/1/diagram.png`
    mockFetch({
      [fileResource().href]: {
        body: htmlPage(`
          <h2>Lecture notes</h2>
          <div class="resourcecontent resourceimg">
            <img class="resourceimage" src="${imageURL}" alt="" />
          </div>
        `),
      },
    })

    await expectFileNames([fileResource()], {}, ["Physics/Lecture notes.png"])
    expect(downloadedURLs()).toEqual([imageURL])
  })

  it("downloads the file behind the link of a Moodle file page", async () => {
    const documentURL = `${MOODLE}/pluginfile.php/21/mod_resource/content/1/handout.docx`
    mockFetch({
      [fileResource().href]: {
        body: htmlPage(`
          <div class="resourceworkaround">
            Click <a href="${documentURL}" onclick="window.open(this.href); return false;">handout.docx</a>
            link to view the file.
          </div>
        `),
      },
    })

    await expectFileNames([fileResource()], {}, ["Physics/Lecture notes.docx"])
    expect(downloadedURLs()).toEqual([documentURL])
  })

  it("downloads the file of a Moodle file page that is written on a single line", async () => {
    const documentURL = `${MOODLE}/pluginfile.php/21/mod_resource/content/1/handout.docx`
    const minifiedMainRegion =
      `<a href="${COURSE_LINK}">Back to the course</a>` +
      `<span role="link" data-url="${documentURL}" onclick="window.open('${documentURL}'); return false;">handout.docx</span>`
    mockFetch({
      [fileResource().href]: { body: htmlPage(minifiedMainRegion) },
    })

    await expectFileNames([fileResource()], {}, ["Physics/Lecture notes.docx"])
    expect(downloadedURLs()).toEqual([documentURL])
  })

  it("downloads a file that a link activity redirects to", async () => {
    const externalURL = "https://files.example.org/papers/paper-1.pdf"
    mockFetch({
      [urlResource().href]: { url: externalURL, contentType: "application/pdf" },
    })

    await expectFileNames([urlResource()], {}, ["Physics/Reading.pdf"])
    expect(downloadedURLs()).toEqual([externalURL])
  })

  it("puts a file of an inline folder into a folder of that name", async () => {
    await expectFileNames([pluginFile({ partOfFolder: "Slides: part 1" })], {}, [
      "Physics/Slides part 1/lecture.pdf",
    ])
  })

  it("recreates the subfolders of a file from a folder page", async () => {
    await expectFileNames(
      [pluginFile({ partOfFolder: "Lab materials", subfolders: ["Solutions", "Week: 1"] })],
      {},
      ["Physics/Lab materials/Solutions/Week 1/lecture.pdf"]
    )
  })

  it("saves a file of a folder page into its course, section, folder and subfolders", async () => {
    await expectFileNames(
      [pluginFile({ partOfFolder: "Lab materials", subfolders: ["Solutions"] })],
      { folderStructure: "CourseSectionFile" },
      ["Physics/Oscillations/Lab materials/Solutions/lecture.pdf"]
    )
  })

  it("keeps the subfolders when files are saved without course and section folders", async () => {
    await expectFileNames(
      [pluginFile({ partOfFolder: "Lab materials", subfolders: ["Solutions"] })],
      { folderStructure: NO_SUBFOLDERS },
      ["Lab materials/Solutions/lecture.pdf"]
    )
  })

  it("does not let the name of a subfolder lead out of the download folder", async () => {
    await expectFileNames(
      [pluginFile({ partOfFolder: "Lab materials", subfolders: ["..", "Solutions"] })],
      {},
      ["Physics/Lab materials/Solutions/lecture.pdf"]
    )
  })

  it("saves a file of a folder page without a name into its subfolders", async () => {
    await expectFileNames([pluginFile({ partOfFolder: "", subfolders: ["Solutions"] })], {}, [
      "Physics/Solutions/lecture.pdf",
    ])
  })

  it("downloads an inline folder as a zip file", async () => {
    const folder = folderResource({ isInline: true, href: `${MOODLE}/mod/folder/download.php` })

    await expectFileNames([folder], {}, ["Physics/Exercises.zip"])
    expect(downloadedURLs()).toEqual([folder.href])
  })

  it("downloads a folder with a download button as a zip file", async () => {
    mockFetch({
      [folderResource().href]: {
        body: htmlPage(`
          <a href="${MOODLE}/pluginfile.php/41/mod_folder/content/2/sheet%201.pdf">sheet 1.pdf</a>
          <form method="post" action="${MOODLE}/mod/folder/download_folder.php">
            <input type="hidden" name="id" value="41" />
            <button type="submit">Download folder</button>
          </form>
        `),
      },
    })

    await expectFileNames([folderResource()], {}, ["Physics/Exercises.zip"])
    expect(downloadedURLs()).toEqual([`${MOODLE}/mod/folder/download_folder.php?id=41`])
  })

  const folderPage = htmlPage(`
    <div class="foldertree">
      <a href="${MOODLE}/pluginfile.php/41/mod_folder/content/2/sheet%201.pdf?forcedownload=1">sheet 1.pdf</a>
      <a href="${MOODLE}/pluginfile.php/41/mod_folder/content/2/solutions/sheet%201%20solution.pdf">sheet 1 solution.pdf</a>
    </div>
    <form method="post" action="${MOODLE}/mod/folder/download_folder.php">
      <input type="hidden" name="id" value="41" />
    </form>
  `)

  it("downloads the files of a folder one by one into their subfolders when zip download is switched off", async () => {
    mockFetch({ [folderResource().href]: { body: folderPage } })

    await expectFileNames([folderResource()], { downloadFolderAsZip: false }, [
      "Physics/Exercises/sheet 1.pdf",
      "Physics/Exercises/solutions/sheet 1 solution.pdf",
    ])
    expect(downloadedURLs()).toEqual([
      `${MOODLE}/pluginfile.php/41/mod_folder/content/2/sheet%201.pdf?forcedownload=1`,
      `${MOODLE}/pluginfile.php/41/mod_folder/content/2/solutions/sheet%201%20solution.pdf`,
    ])
  })

  it("puts name prefixes in front of the folder name for files of a folder", async () => {
    mockFetch({ [folderResource().href]: { body: folderPage } })

    await expectFileNames(
      [folderResource()],
      {
        downloadFolderAsZip: false,
        folderStructure: "CourseSectionFile",
        prependFileIndexToFileName: true,
      },
      [
        "Physics/Oscillations/001_Exercises/sheet 1.pdf",
        "Physics/Oscillations/001_Exercises/solutions/sheet 1 solution.pdf",
      ]
    )
  })

  const video: VideoServiceResource = {
    ...pluginFile(),
    type: "videoservice",
    name: "Lecture recording",
    href: `${MOODLE}/mod/videoservice/view.php/cm/51/video/7/view`,
    src: `${MOODLE}/mod/videoservice/file.php/abc/recording-7.mp4`,
  }

  it("names a video after the Moodle name", async () => {
    await expectFileNames([video], {}, ["Physics/Lecture recording.mp4"])
    expect(downloadedURLs()).toEqual([video.src])
  })

  it("names a video after its URL when Moodle names are switched off", async () => {
    await expectFileNames([video], { useMoodleFileName: false }, ["Physics/recording-7.mp4"])
  })
})

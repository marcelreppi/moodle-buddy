import { beforeEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import type { CourseData, FolderResource, Resource, SeenAfterDownload } from "types"
import { markSavedResourcesAsSeen } from "../seenAfterDownload"

const MOODLE = "https://moodle.example.edu"
const COURSE_LINK = `${MOODLE}/course/view.php?id=1`
const OTHER_COURSE_LINK = `${MOODLE}/course/view.php?id=2`
const TAB_ID = 7
const NEW_FILE = `${MOODLE}/mod/resource/view.php?id=11`
const OTHER_NEW_FILE = `${MOODLE}/mod/resource/view.php?id=12`
const FOLDER_ARCHIVE = `${MOODLE}/mod/folder/download_folder.php?id=20`
const FIRST_FILE_IN_FOLDER = `${MOODLE}/pluginfile.php/20/mod_folder/content/1/a.pdf`
const SECOND_FILE_IN_FOLDER = `${MOODLE}/pluginfile.php/20/mod_folder/content/1/b.pdf`
const NEW_ACTIVITY = `${MOODLE}/mod/forum/view.php?id=30`

function newFile(href: string, overrides: Partial<Resource> = {}): Resource {
  return {
    href,
    name: href,
    type: "file",
    section: "General",
    isNew: true,
    isUpdated: false,
    resourceIndex: 1,
    sectionIndex: 1,
    ...overrides,
  }
}

function newFileInFolder(href: string): Resource {
  return newFile(href, { type: "pluginfile", folderArchiveURL: FOLDER_ARCHIVE })
}

const folderArchive: FolderResource = {
  ...newFile(FOLDER_ARCHIVE, { isNew: false }),
  type: "folder",
  isInline: true,
}

function unseen(newResources: string[]): CourseData {
  return { seenResources: [], newResources, seenActivities: [], newActivities: [NEW_ACTIVITY] }
}

let courseData: Record<string, CourseData>

function seenAfterDownload(
  listedResources: Resource[],
  includesActivities = true
): SeenAfterDownload {
  return { listedResources, includesActivities }
}

function endDownload(
  listedResources: Resource[],
  downloadedResources: Resource[],
  savedResources: Resource[],
  includesActivities = true
) {
  return markSavedResourcesAsSeen(
    {
      courseLink: COURSE_LINK,
      resources: downloadedResources,
      seenAfterDownload: seenAfterDownload(listedResources, includesActivities),
    },
    savedResources,
    TAB_ID
  )
}

describe("marking saved resources as seen", () => {
  beforeEach(() => {
    courseData = { [COURSE_LINK]: unseen([NEW_FILE, OTHER_NEW_FILE]) }
    vi.mocked(chrome.storage.local.get).mockImplementation(async () => ({ courseData }))
    vi.mocked(chrome.storage.local.set).mockImplementation(async (items) => {
      courseData = (items as { courseData: Record<string, CourseData> }).courseData
    })
    Object.assign(chrome, { tabs: { sendMessage: vi.fn(async () => undefined) } })
  })

  it("marks the saved file and keeps the one that was not saved as new", async () => {
    const files = [newFile(NEW_FILE), newFile(OTHER_NEW_FILE)]

    await endDownload(files, files, [files[0]])

    expect(courseData[COURSE_LINK]).toMatchObject({
      seenResources: [NEW_FILE],
      newResources: [OTHER_NEW_FILE],
    })
  })

  it("tells the page of the download once the files are stored as seen", async () => {
    const files = [newFile(NEW_FILE)]
    vi.mocked(chrome.tabs.sendMessage).mockImplementation(async () => {
      expect(courseData[COURSE_LINK].seenResources).toEqual([NEW_FILE])
    })

    await endDownload(files, files, files)

    expect(chrome.tabs.sendMessage).toHaveBeenCalledExactlyOnceWith(TAB_ID, {
      command: COMMANDS.DOWNLOAD_MARKED_AS_SEEN,
      pageLink: COURSE_LINK,
    })
  })

  it("keeps the files marked when the tab of the page was closed", async () => {
    const files = [newFile(NEW_FILE)]
    vi.mocked(chrome.tabs.sendMessage).mockRejectedValue(
      new Error("Could not establish connection. Receiving end does not exist.")
    )

    await endDownload(files, files, files)

    expect(courseData[COURSE_LINK].seenResources).toEqual([NEW_FILE])
  })

  it("marks every file of a folder whose ZIP file was saved", async () => {
    const files = [
      newFileInFolder(FIRST_FILE_IN_FOLDER),
      newFileInFolder(SECOND_FILE_IN_FOLDER),
      newFile(NEW_FILE),
    ]
    courseData = { [COURSE_LINK]: unseen(files.map((file) => file.href)) }

    await endDownload(files, [folderArchive, files[2]], [folderArchive])

    expect(courseData[COURSE_LINK]).toMatchObject({
      seenResources: [FIRST_FILE_IN_FOLDER, SECOND_FILE_IN_FOLDER],
      newResources: [NEW_FILE],
    })
  })

  it("marks no file of a folder whose ZIP file was not saved", async () => {
    const files = [newFileInFolder(FIRST_FILE_IN_FOLDER), newFile(NEW_FILE)]
    courseData = { [COURSE_LINK]: unseen(files.map((file) => file.href)) }

    await endDownload(files, [folderArchive, files[1]], [files[1]])

    expect(courseData[COURSE_LINK]).toMatchObject({
      seenResources: [NEW_FILE],
      newResources: [FIRST_FILE_IN_FOLDER],
    })
  })

  it("marks the new activities of a dashboard download of which a file was saved", async () => {
    const files = [newFile(NEW_FILE), newFile(OTHER_NEW_FILE)]

    await endDownload(files, files, [files[0]])

    expect(courseData[COURSE_LINK]).toMatchObject({
      seenActivities: [NEW_ACTIVITY],
      newActivities: [],
    })
  })

  it("marks the new activities of a dashboard download that had no files", async () => {
    await endDownload([], [], [])

    expect(courseData[COURSE_LINK]).toMatchObject({
      seenActivities: [NEW_ACTIVITY],
      newActivities: [],
    })
  })

  it("keeps the new activities when every file of a dashboard download failed", async () => {
    const files = [newFile(NEW_FILE), newFile(OTHER_NEW_FILE)]

    await endDownload(files, files, [])

    expect(courseData[COURSE_LINK]).toMatchObject(unseen([NEW_FILE, OTHER_NEW_FILE]))
  })

  it("keeps the new activities after a download from a course page", async () => {
    const files = [newFile(NEW_FILE)]
    const includesActivities = false

    await endDownload(files, files, files, includesActivities)

    expect(courseData[COURSE_LINK]).toMatchObject({
      seenResources: [NEW_FILE],
      newActivities: [NEW_ACTIVITY],
    })
  })

  it("leaves a download alone that marks nothing, like one of the video service", async () => {
    await markSavedResourcesAsSeen(
      { courseLink: COURSE_LINK, resources: [newFile(NEW_FILE)] },
      [newFile(NEW_FILE)],
      TAB_ID
    )

    expect(chrome.storage.local.set).not.toHaveBeenCalled()
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalled()
  })

  it("stores nothing for a page whose data was cleared during the download", async () => {
    courseData = {}
    const files = [newFile(NEW_FILE)]

    await endDownload(files, files, files)

    expect(chrome.storage.local.set).not.toHaveBeenCalled()
  })

  it("keeps the files of two courses whose downloads end at the same time", async () => {
    courseData = {
      [COURSE_LINK]: unseen([NEW_FILE]),
      [OTHER_COURSE_LINK]: unseen([OTHER_NEW_FILE]),
    }
    const fileOfCourse = [newFile(NEW_FILE)]
    const fileOfOtherCourse = [newFile(OTHER_NEW_FILE)]

    await Promise.all([
      endDownload(fileOfCourse, fileOfCourse, fileOfCourse),
      markSavedResourcesAsSeen(
        {
          courseLink: OTHER_COURSE_LINK,
          resources: fileOfOtherCourse,
          seenAfterDownload: seenAfterDownload(fileOfOtherCourse),
        },
        fileOfOtherCourse
      ),
    ])

    expect(courseData[COURSE_LINK].seenResources).toEqual([NEW_FILE])
    expect(courseData[OTHER_COURSE_LINK].seenResources).toEqual([OTHER_NEW_FILE])
  })

  it("marks the files of the next download after storing failed for one", async () => {
    const files = [newFile(NEW_FILE)]
    vi.mocked(chrome.storage.local.set).mockRejectedValueOnce(new Error("QUOTA_BYTES"))
    await expect(endDownload(files, files, files)).rejects.toThrow("QUOTA_BYTES")

    await endDownload(files, files, files)

    expect(courseData[COURSE_LINK].seenResources).toEqual([NEW_FILE])
  })
})

import { afterEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "../src/shared/constants"
import defaultExtensionOptions from "../src/shared/defaultExtensionOptions"
import type {
  Activity,
  CourseData,
  DownloadMessage,
  DownloadProgressMessage,
  FileResource,
  FolderResource,
  Resource,
} from "../src/types"
import { type FakeBrowser, createFakeBrowser } from "./fakeBrowser"
import {
  COURSE_LINK,
  MOODLE,
  fileResource,
  folderResource,
  htmlPage,
  mockFetch,
  pluginFile,
  urlResource,
} from "./moodleFakes"
import { settle } from "./settle"

const OTHER_COURSE_LINK = `${MOODLE}/course/view.php?id=2`
const DOWNLOAD_ID = "download-of-course"
const MONDAY = "Mon, 01 Jun 2026 08:00:00 GMT"
const TUESDAY = "Tue, 02 Jun 2026 08:00:00 GMT"
const FOLDER_ARCHIVE = `${MOODLE}/mod/folder/download_folder.php?id=20`

function newFile(name: string, overrides: Partial<FileResource> = {}): FileResource {
  return pluginFile({
    name,
    href: `${MOODLE}/pluginfile.php/11/mod_resource/content/1/${name}`,
    isNew: true,
    ...overrides,
  })
}

function newActivity(id: number): Activity {
  return {
    ...newFile("forum"),
    href: `${MOODLE}/mod/forum/view.php?id=${id}`,
    type: "activity",
    activityType: "forum",
  }
}

const first = newFile("first.pdf")
const second = newFile("second.pdf")
const forum = newActivity(30)
const laterForum = newActivity(31)

function unseen(resources: Resource[], activities: Activity[] = [forum]): CourseData {
  return {
    seenResources: [],
    newResources: resources.map((resource) => resource.href),
    seenActivities: [],
    newActivities: activities.map((activity) => activity.href),
  }
}

let browser: FakeBrowser

async function startBackground(courseData: Record<string, CourseData>, stored = {}) {
  vi.resetModules()
  browser = createFakeBrowser({ options: defaultExtensionOptions, courseData, ...stored })
  vi.stubGlobal("chrome", browser.chrome)
  vi.stubGlobal("fetch", vi.fn())
  await import("../src/background-scripts/downloader")
}

interface DownloadSetup {
  listed: Resource[]
  activities?: Activity[]
  downloaded?: Resource[]
  marksActivities?: boolean
}

function downloadMessage({
  listed,
  activities = [forum],
  downloaded = listed,
  marksActivities = true,
}: DownloadSetup): DownloadMessage {
  return {
    command: COMMANDS.DOWNLOAD,
    id: DOWNLOAD_ID,
    courseLink: COURSE_LINK,
    courseName: "Physics",
    courseShortcut: "PHY",
    resources: downloaded,
    options: defaultExtensionOptions,
    seenAfterDownload: {
      items: { resources: listed, activities },
      seenActivityHrefs: marksActivities ? activities.map((activity) => activity.href) : [],
    },
  }
}

async function startDownload(setup: DownloadSetup, expectedBrowserDownloads: number) {
  await browser.sendFromPage(downloadMessage(setup))
  await vi.waitFor(() => expect(browser.downloads).toHaveLength(expectedBrowserDownloads))
  await settle()
}

function storedCourse(link = COURSE_LINK): CourseData {
  return browser.storage().courseData[link]
}

function lastProgress(): DownloadProgressMessage | undefined {
  const progress = browser.sent.filter((m) => m.command === COMMANDS.DOWNLOAD_PROGRESS)
  return progress[progress.length - 1]
}

async function expectEnd(expected: { completed: number; errors: number }) {
  await vi.waitFor(() => expect(lastProgress()).toMatchObject({ isDone: true, ...expected }))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("what a download marks as seen", () => {
  it("marks a file as soon as it is saved, while other files are still running", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first, second]) })
    await startDownload({ listed: [first, second] }, 2)

    await browser.completeDownload(1)
    await settle()

    expect(lastProgress()).toMatchObject({ isDone: false })
    expect(storedCourse()).toMatchObject({
      seenResources: [first.href],
      newResources: [second.href],
    })
  })

  it("keeps a file as new whose download was interrupted", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first, second]) })
    await startDownload({ listed: [first, second] }, 2)

    await browser.completeDownload(1)
    await browser.interruptDownload(2)

    await expectEnd({ completed: 1, errors: 1 })
    expect(storedCourse()).toMatchObject({
      seenResources: [first.href],
      newResources: [second.href],
    })
  })

  it("keeps the files that were saved before the student cancelled, and ends the download", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first, second]) })
    await startDownload({ listed: [first, second] }, 2)
    await browser.completeDownload(1)

    await browser.sendFromPage({ command: COMMANDS.CANCEL_DOWNLOAD, courseLink: COURSE_LINK })

    await expectEnd({ completed: 1, errors: 0 })
    expect(lastProgress()).toMatchObject({ total: 1 })
    expect(browser.chrome.downloads.cancel).toHaveBeenCalledExactlyOnceWith(2)
    expect(storedCourse()).toMatchObject({
      seenResources: [first.href],
      newResources: [second.href],
    })
  })

  it("lets the same course be downloaded again right after a cancel", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first]) })
    await startDownload({ listed: [first] }, 1)

    await browser.sendFromPage({ command: COMMANDS.CANCEL_DOWNLOAD, courseLink: COURSE_LINK })
    await startDownload({ listed: [first] }, 2)
    await browser.completeDownload(2)

    await expectEnd({ completed: 1, errors: 0 })
    expect(storedCourse().seenResources).toEqual([first.href])
  })

  it("tells the page about the end once everything is stored", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first]) })
    const seenWhenPageIsTold: string[][] = []
    browser.chrome.tabs.sendMessage.mockImplementation(async () => {
      seenWhenPageIsTold.push(storedCourse().seenResources)
    })
    await startDownload({ listed: [first] }, 1)

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(seenWhenPageIsTold).toEqual([[first.href]])
    expect(browser.chrome.tabs.sendMessage).toHaveBeenCalledExactlyOnceWith(
      expect.any(Number),
      expect.objectContaining({
        command: COMMANDS.DOWNLOAD_MARKED_AS_SEEN,
        pageLink: COURSE_LINK,
      })
    )
  })

  it("keeps a link as new that Moodle shows as a file but that leads to a sign-in page", async () => {
    const link = { ...urlResource({ isNew: true }), fileType: "PDF" } satisfies Resource
    await startBackground({ [COURSE_LINK]: unseen([link]) })
    mockFetch({
      [link.href]: { url: "https://idp.example.org/signin", body: "<html>Sign in</html>" },
    })

    await browser.sendFromPage(downloadMessage({ listed: [link] }))

    await expectEnd({ completed: 0, errors: 1 })
    expect(lastProgress()?.failure).toEqual({ name: link.name, reason: "WEB_PAGE" })
    expect(browser.downloads).toEqual([])
    expect(storedCourse()).toMatchObject({ seenResources: [], newResources: [link.href] })
  })

  it("marks a link to a website as seen, for which there is nothing to save", async () => {
    const link = { ...urlResource({ isNew: true }), fileType: "MARKUP" } satisfies Resource
    await startBackground({ [COURSE_LINK]: unseen([link]) })
    mockFetch({
      [link.href]: { url: "https://www.example.org/article", body: "<html>Article</html>" },
    })

    await browser.sendFromPage(downloadMessage({ listed: [link] }))

    await expectEnd({ completed: 0, errors: 0 })
    expect(storedCourse().seenResources).toEqual([link.href])
  })

  it("marks an empty folder as seen", async () => {
    const folder = folderResource({ isNew: true })
    await startBackground({ [COURSE_LINK]: unseen([folder]) })
    mockFetch({ [folder.href]: { body: htmlPage("<p>No files</p>") } })

    await browser.sendFromPage(downloadMessage({ listed: [folder] }))

    await expectEnd({ completed: 0, errors: 0 })
    expect(storedCourse().seenResources).toEqual([folder.href])
  })

  it("stores the revision that was saved, not the older one that the page listed", async () => {
    const file = fileResource({ isUpdated: true, lastModified: MONDAY })
    await startBackground({
      [COURSE_LINK]: {
        seenResources: [file.href],
        newResources: [],
        seenActivities: [],
        newActivities: [],
        lastModifiedHeaders: { [file.href]: "Sun, 31 May 2026 08:00:00 GMT" },
      },
    })
    mockFetch({
      [file.href]: {
        url: `${MOODLE}/pluginfile.php/21/mod_resource/content/2/notes.pdf`,
        contentType: "application/pdf",
        lastModified: TUESDAY,
      },
    })
    await startDownload({ listed: [file], activities: [] }, 1)

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(storedCourse().lastModifiedHeaders).toEqual({ [file.href]: TUESDAY })
  })

  it("marks every listed file of a folder whose ZIP file was saved, with its listed date", async () => {
    const inFolder = (name: string) =>
      newFile(name, { folderArchiveURL: FOLDER_ARCHIVE, lastModified: MONDAY })
    const files = [inFolder("a.pdf"), inFolder("b.pdf"), first]
    const archive: FolderResource = {
      ...folderResource({ href: FOLDER_ARCHIVE }),
      isInline: true,
    }
    await startBackground({
      [COURSE_LINK]: { ...unseen(files), lastModifiedHeaders: {} },
    })
    await startDownload({ listed: files, downloaded: [archive, first] }, 2)

    await browser.completeDownload(1)
    await browser.interruptDownload(2)

    await expectEnd({ completed: 1, errors: 1 })
    expect(storedCourse()).toMatchObject({
      seenResources: [files[0].href, files[1].href],
      newResources: [first.href],
      lastModifiedHeaders: { [files[0].href]: MONDAY, [files[1].href]: MONDAY },
    })
  })

  it("marks a file that is listed twice when one of its two downloads was saved", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first]) })
    await startDownload({ listed: [first], downloaded: [first, { ...first }] }, 2)

    await browser.completeDownload(1)
    await browser.interruptDownload(2)

    await expectEnd({ completed: 1, errors: 1 })
    expect(storedCourse().seenResources).toEqual([first.href])
  })

  it("starts a download only once when the same request arrives twice at the same time", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first, second]) })
    const message = downloadMessage({ listed: [first, second] })

    await Promise.all([browser.sendFromPage(message), browser.sendFromPage(message)])
    await settle()

    expect(browser.downloads).toHaveLength(2)
  })

  it("marks nothing for a download of a page that does not remember what was seen", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first]) })
    const { seenAfterDownload, ...message } = downloadMessage({ listed: [first] })
    await browser.sendFromPage(message)
    await vi.waitFor(() => expect(browser.downloads).toHaveLength(1))
    await settle()

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(storedCourse()).toEqual(unseen([first]))
    expect(browser.chrome.tabs.sendMessage).not.toHaveBeenCalled()
  })

  it("still ends the download when the saved files cannot be stored", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first]) })
    await startDownload({ listed: [first] }, 1)
    browser.chrome.storage.local.set.mockRejectedValue(new Error("QUOTA_BYTES quota exceeded"))

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
  })
})

describe("the activities that a dashboard download marks as seen", () => {
  it("marks them even when every file failed", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first]) })
    await startDownload({ listed: [first] }, 1)

    await browser.interruptDownload(1)

    await expectEnd({ completed: 0, errors: 1 })
    expect(storedCourse()).toMatchObject({
      newResources: [first.href],
      seenActivities: [forum.href],
      newActivities: [],
    })
  })

  it("keeps an activity as new that was only found while the download was running", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first]) })
    await startDownload({ listed: [first] }, 1)
    const courseData = browser.storage().courseData
    courseData[COURSE_LINK].newActivities.push(laterForum.href)
    browser.setStorage({ courseData })

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(storedCourse()).toMatchObject({
      seenActivities: [forum.href],
      newActivities: [laterForum.href],
    })
  })

  it("keeps the activities of a download from a course page as they are", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first]) })
    await startDownload({ listed: [first], marksActivities: false }, 1)

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(storedCourse()).toMatchObject({ seenActivities: [], newActivities: [forum.href] })
  })
})

describe("the update count of a course after a download", () => {
  const counts = {
    nUpdates: 4,
    nUpdatesByCourseLink: { [COURSE_LINK]: 3, [OTHER_COURSE_LINK]: 1 },
  }

  it("is lowered with every saved file, also when the tab of the page was closed", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first, second]) }, counts)
    browser.closeTab()
    await startDownload({ listed: [first, second] }, 2)

    await browser.completeDownload(1)
    await browser.interruptDownload(2)

    await expectEnd({ completed: 1, errors: 1 })
    expect(browser.storage()).toMatchObject({
      nUpdates: 2,
      nUpdatesByCourseLink: { [COURSE_LINK]: 1, [OTHER_COURSE_LINK]: 1 },
    })
  })

  it("stays out of the total for a page that is not a watched course", async () => {
    const watchedCounts = { nUpdates: 1, nUpdatesByCourseLink: { [OTHER_COURSE_LINK]: 1 } }
    await startBackground({ [COURSE_LINK]: unseen([first]) }, watchedCounts)
    await startDownload({ listed: [first] }, 1)

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(browser.storage()).toMatchObject(watchedCounts)
  })
})

describe("downloads of two courses that end at the same time", () => {
  it("keep the saved files of both courses", async () => {
    const fileOfOtherCourse = newFile("other.pdf")
    await startBackground({
      [COURSE_LINK]: unseen([first]),
      [OTHER_COURSE_LINK]: unseen([fileOfOtherCourse]),
    })
    await browser.sendFromPage(downloadMessage({ listed: [first] }))
    await browser.sendFromPage({
      ...downloadMessage({ listed: [fileOfOtherCourse] }),
      id: "download-of-other-course",
      courseLink: OTHER_COURSE_LINK,
    })
    await vi.waitFor(() => expect(browser.downloads).toHaveLength(2))
    await settle()

    await Promise.all([browser.completeDownload(1), browser.completeDownload(2)])
    await settle()

    expect(storedCourse().seenResources).toEqual([first.href])
    expect(storedCourse(OTHER_COURSE_LINK).seenResources).toEqual([fileOfOtherCourse.href])
  })
})

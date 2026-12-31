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
const STORAGE_FAILURE = "QUOTA_BYTES quota exceeded"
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
    unseenRevisions: {},
  }
}

let browser: FakeBrowser
let storeScan: typeof import("../src/background-scripts/trackingStore").storeScan
let storeSeenMarking: typeof import("../src/background-scripts/trackingStore").storeSeenMarking

async function startBackground(courseData: Record<string, CourseData>, stored = {}) {
  vi.resetModules()
  browser = createFakeBrowser({ options: defaultExtensionOptions, courseData, ...stored })
  vi.stubGlobal("chrome", browser.chrome)
  vi.stubGlobal("fetch", vi.fn())
  await import("../src/background-scripts/downloader")
  // What a scan or a marking of another tab stores in the meantime
  ;({ storeScan, storeSeenMarking } = await import("../src/background-scripts/trackingStore"))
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
      detectFileUpdates: true,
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

function failNextWriteOfTrackingData() {
  const { set } = browser.chrome.storage.local
  const write = set.getMockImplementation()
  let hasFailed = false
  set.mockImplementation(async (items) => {
    if (!hasFailed && "courseData" in items) {
      hasFailed = true
      throw new Error(STORAGE_FAILURE)
    }
    await write?.(items)
  })
}

/** Lets the next change of the tracking data wait, like a slow disk, until the result is called. */
function holdBackNextWriteOfTrackingData(): () => void {
  const { set } = browser.chrome.storage.local
  const write = set.getMockImplementation()
  let release!: () => void
  const isReleased = new Promise<void>((resolve) => {
    release = resolve
  })
  let isHeldBack = false
  set.mockImplementation(async (items) => {
    if (!isHeldBack && "courseData" in items) {
      isHeldBack = true
      await isReleased
    }
    await write?.(items)
  })
  return release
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

  it("marks a saved file that the page did not list when the download started", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first], []) })
    await startDownload({ listed: [], downloaded: [first], activities: [] }, 1)

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(storedCourse()).toMatchObject({ seenResources: [first.href], newResources: [] })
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
    const link = urlResource({ isNew: true, linksToFile: true })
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

  it("keeps a file link as new when the browser saved the sign-in page of another site", async () => {
    const link = urlResource({ isNew: true, linksToFile: true })
    const target = "https://library.example.org/paper.pdf"
    await startBackground({ [COURSE_LINK]: unseen([link]) })
    mockFetch({ [link.href]: { url: target, contentType: "application/pdf" } })
    await startDownload({ listed: [link] }, 1)
    browser.describeDownload(1, { mime: "text/html", finalUrl: "https://idp.example.org/signin" })

    await browser.completeDownload(1)

    await expectEnd({ completed: 0, errors: 1 })
    expect(lastProgress()?.failure).toEqual({ name: "Reading.pdf", reason: "WEB_PAGE" })
    expect(browser.chrome.downloads.removeFile).toHaveBeenCalledWith(1)
    expect(storedCourse()).toMatchObject({ seenResources: [], newResources: [link.href] })
  })

  it("keeps a web page that a link leads to and that Moodle stores as a file", async () => {
    const link = urlResource({ isNew: true, linksToFile: true })
    const target = `${MOODLE}/pluginfile.php/21/mod_resource/content/1/notes.html`
    await startBackground({ [COURSE_LINK]: unseen([link]) })
    mockFetch({ [link.href]: { url: target, contentType: "text/html" } })
    await startDownload({ listed: [link] }, 1)
    browser.describeDownload(1, { mime: "text/html", finalUrl: target })

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(browser.chrome.downloads.removeFile).not.toHaveBeenCalled()
    expect(storedCourse().seenResources).toEqual([link.href])
  })

  it("marks a web page as seen that Moodle stores as a file", async () => {
    const page = newFile("glossary.html")
    await startBackground({ [COURSE_LINK]: unseen([page]) })
    await startDownload({ listed: [page] }, 1)
    browser.describeDownload(1, { mime: "text/html", finalUrl: page.href })

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(storedCourse().seenResources).toEqual([page.href])
  })

  it("marks a link to a website as seen, for which there is nothing to save", async () => {
    const link = urlResource({ isNew: true, linksToFile: false })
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

  it("starts nothing when the student cancels while the download is being prepared", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first]) })
    let finishReadingOptions!: () => void
    const optionsAreRead = new Promise<void>((resolve) => {
      finishReadingOptions = resolve
    })
    const { get } = browser.chrome.storage.local
    const readStorage = get.getMockImplementation()
    get.mockImplementationOnce(async (keys) => {
      await optionsAreRead
      return readStorage?.(keys) ?? {}
    })

    const request = browser.sendFromPage(downloadMessage({ listed: [first] }))
    await settle()
    await browser.sendFromPopup({ command: COMMANDS.CANCEL_DOWNLOAD, courseLink: COURSE_LINK })
    finishReadingOptions()
    await request
    await settle()

    expect(browser.downloads).toEqual([])
    expect(storedCourse()).toEqual(unseen([first]))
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
    browser.chrome.storage.local.set.mockRejectedValue(new Error(STORAGE_FAILURE))

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
  })

  it("stores a file with the next one when it could not be stored at first", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first, second], []) })
    await startDownload({ listed: [first, second], activities: [] }, 2)
    failNextWriteOfTrackingData()

    await browser.completeDownload(1)
    await settle()
    expect(storedCourse().seenResources).toEqual([])
    await browser.completeDownload(2)

    await expectEnd({ completed: 2, errors: 0 })
    expect(storedCourse()).toMatchObject({
      seenResources: [first.href, second.href],
      newResources: [],
    })
  })

  it("stores the last file at the end when it could not be stored at first", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first], []) })
    await startDownload({ listed: [first], activities: [] }, 1)
    failNextWriteOfTrackingData()

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(storedCourse().seenResources).toEqual([first.href])
  })

  it("reads the stored data once for every file it marks", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first, second], []) })
    await startDownload({ listed: [first, second], activities: [] }, 2)
    const { get } = browser.chrome.storage.local
    get.mockClear()

    await browser.completeDownload(1)
    await settle()
    await browser.completeDownload(2)
    await expectEnd({ completed: 2, errors: 0 })

    const readsOfTracking = get.mock.calls.filter(([keys]) => String(keys).includes("courseData"))
    expect(readsOfTracking).toHaveLength(2)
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

  it("keeps the updates that a later scan found and the download did not save", async () => {
    const foundLater = [newFile("third.pdf"), newFile("fourth.pdf")]
    await startBackground({ [COURSE_LINK]: unseen([first], []) }, counts)
    await startDownload({ listed: [first], activities: [] }, 1)
    await storeScan(COURSE_LINK, {
      items: { resources: [first, ...foundLater], activities: [] },
      hrefsWithUnknownDate: [],
      detectFileUpdates: false,
    })
    expect(browser.storage().nUpdatesByCourseLink[COURSE_LINK]).toBe(3)

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(storedCourse().newResources).toEqual(foundLater.map(({ href }) => href))
    expect(browser.storage()).toMatchObject({
      nUpdates: 3,
      nUpdatesByCourseLink: { [COURSE_LINK]: 2, [OTHER_COURSE_LINK]: 1 },
    })
  })

  it("counts a new file that a scan found after the saved one was gone", async () => {
    await startBackground({ [COURSE_LINK]: unseen([first], []) }, counts)
    await startDownload({ listed: [first], activities: [] }, 1)
    await storeScan(COURSE_LINK, {
      items: { resources: [second], activities: [] },
      hrefsWithUnknownDate: [],
      detectFileUpdates: false,
    })
    expect(browser.storage().nUpdatesByCourseLink[COURSE_LINK]).toBe(1)

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(storedCourse().newResources).toEqual([second.href])
    expect(browser.storage()).toMatchObject({
      nUpdates: 2,
      nUpdatesByCourseLink: { [COURSE_LINK]: 1, [OTHER_COURSE_LINK]: 1 },
    })
  })

  it("keeps a total that an earlier version stored without the number of each course", async () => {
    const storedByEarlierVersion = { nUpdates: 2, nUpdatesByCourseLink: {} }
    await startBackground({ [COURSE_LINK]: unseen([first]) }, storedByEarlierVersion)
    await startDownload({ listed: [first] }, 1)

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(browser.storage()).toMatchObject(storedByEarlierVersion)
  })

  it("keeps the number of a course whose stored data does not tell what is still to be seen", async () => {
    const { unseenRevisions: _unseenRevisions, ...storedByEarlierVersion } = unseen([first])
    await startBackground({ [COURSE_LINK]: storedByEarlierVersion }, counts)
    await startDownload({ listed: [first] }, 1)

    await browser.completeDownload(1)

    await expectEnd({ completed: 1, errors: 0 })
    expect(storedCourse().seenResources).toEqual([first.href])
    expect(browser.storage()).toMatchObject(counts)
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

describe("the revisions of a file that scans and downloads find on Moodle", () => {
  const SUNDAY = "Sun, 31 May 2026 08:00:00 GMT"
  const WEDNESDAY = "Wed, 03 Jun 2026 08:00:00 GMT"
  const notes = fileResource()
  const counted = { nUpdates: 0, nUpdatesByCourseLink: { [COURSE_LINK]: 0 } }
  const seenOn = (lastModified: string): CourseData => ({
    ...unseen([], []),
    seenResources: [notes.href],
    lastModifiedHeaders: { [notes.href]: lastModified },
  })
  const neverSeen = unseen([], [])
  const seenBeforeItWentMissing: CourseData = {
    ...unseen([], []),
    missingResources: [notes.href],
    lastModifiedHeaders: { [notes.href]: SUNDAY },
  }

  function moodleHas(lastModified: string) {
    mockFetch({
      [notes.href]: {
        url: `${MOODLE}/pluginfile.php/21/mod_resource/content/2/notes.pdf`,
        contentType: "application/pdf",
        lastModified,
      },
    })
  }

  /** What the page of the course stores when it is read while Moodle has the given revision. */
  function scanFinds(lastModified: string) {
    return storeScan(COURSE_LINK, {
      items: { resources: [{ ...notes, lastModified }], activities: [] },
      hrefsWithUnknownDate: [],
      detectFileUpdates: true,
    })
  }

  /** Starts a download on a page that has listed the file in the given revision. */
  async function startDownloadOf(lastModified: string, id: string, expectedDownloads: number) {
    const listed = [{ ...notes, lastModified }]
    await browser.sendFromPage({ ...downloadMessage({ listed, activities: [] }), id })
    await vi.waitFor(() => expect(browser.downloads).toHaveLength(expectedDownloads))
    await settle()
  }

  async function finish(downloadId: number) {
    await browser.completeDownload(downloadId)
    await settle()
  }

  function updateCount(): number {
    return browser.storage().nUpdatesByCourseLink[COURSE_LINK]
  }

  it.each([
    { kind: "new", before: neverSeen },
    { kind: "back", before: seenBeforeItWentMissing },
  ])(
    "announces a $kind file as updated that changed while its download was running",
    async ({ before }) => {
      await startBackground({ [COURSE_LINK]: before }, counted)
      moodleHas(TUESDAY)
      await scanFinds(TUESDAY)
      await startDownloadOf(TUESDAY, "dashboard", 1)
      await scanFinds(WEDNESDAY)
      expect(updateCount()).toBe(1)

      await finish(1)

      expect(storedCourse()).toMatchObject({
        seenResources: [notes.href],
        newResources: [],
        lastModifiedHeaders: { [notes.href]: TUESDAY },
      })
      expect(storedCourse().reappearedResources).toBeUndefined()
      expect(updateCount()).toBe(1)
      const { resources } = await scanFinds(WEDNESDAY)
      expect(resources[0]).toMatchObject({ isNew: false, isReappeared: false, isUpdated: true })
    }
  )

  it.each([
    { order: "in the order they were started", downloadIds: [1, 2] },
    { order: "in the opposite order", downloadIds: [2, 1] },
  ])("has seen the later of two revisions that were saved $order", async ({ downloadIds }) => {
    await startBackground({ [COURSE_LINK]: seenOn(MONDAY) }, counted)
    moodleHas(TUESDAY)
    await scanFinds(TUESDAY)
    await startDownloadOf(TUESDAY, "dashboard", 1)
    moodleHas(WEDNESDAY)
    await scanFinds(WEDNESDAY)
    await startDownloadOf(WEDNESDAY, "course page", 2)

    await finish(downloadIds[0])
    await finish(downloadIds[1])

    expect(storedCourse().lastModifiedHeaders).toEqual({ [notes.href]: WEDNESDAY })
    expect(updateCount()).toBe(0)
    expect((await scanFinds(WEDNESDAY)).resources[0].isUpdated).toBe(false)
  })

  it("does not announce a file again that another tab has seen in a later revision meanwhile", async () => {
    await startBackground({ [COURSE_LINK]: seenOn(SUNDAY) }, counted)
    moodleHas(MONDAY)
    await scanFinds(MONDAY)
    await startDownloadOf(MONDAY, "dashboard", 1)
    const inOtherTab = await scanFinds(TUESDAY)
    await storeSeenMarking(COURSE_LINK, { items: inOtherTab })

    await finish(1)

    expect(storedCourse().lastModifiedHeaders).toEqual({ [notes.href]: TUESDAY })
    expect(updateCount()).toBe(0)
    expect((await scanFinds(TUESDAY)).resources[0].isUpdated).toBe(false)
  })

  it("has seen a revision that was saved before any scan found it", async () => {
    await startBackground({ [COURSE_LINK]: seenOn(MONDAY) }, counted)
    await scanFinds(MONDAY)
    moodleHas(TUESDAY)
    await startDownloadOf(MONDAY, "course page", 1)

    await finish(1)

    expect(storedCourse().lastModifiedHeaders).toEqual({ [notes.href]: TUESDAY })
    expect(updateCount()).toBe(0)
    expect((await scanFinds(TUESDAY)).resources[0].isUpdated).toBe(false)
  })

  it("has seen the saved revision of an updated file that changed again before the download", async () => {
    await startBackground({ [COURSE_LINK]: seenOn(SUNDAY) }, counted)
    await scanFinds(MONDAY)
    moodleHas(TUESDAY)
    await startDownloadOf(MONDAY, "dashboard", 1)

    await finish(1)

    expect(storedCourse().lastModifiedHeaders).toEqual({ [notes.href]: TUESDAY })
    expect(updateCount()).toBe(0)
  })

  it("announces a revision that a download found on Moodle and could not save", async () => {
    await startBackground({ [COURSE_LINK]: seenOn(MONDAY) }, counted)
    await scanFinds(MONDAY)
    moodleHas(TUESDAY)
    await startDownloadOf(MONDAY, "course page", 1)

    await browser.interruptDownload(1)
    await settle()

    expect(storedCourse().lastModifiedHeaders).toEqual({ [notes.href]: MONDAY })
    expect(updateCount()).toBe(1)
  })

  /** What the page stores when it is read while the dates of files are not compared. */
  function scanWithoutDates(resources: Resource[]) {
    return storeScan(COURSE_LINK, {
      items: { resources, activities: [] },
      hrefsWithUnknownDate: [],
      detectFileUpdates: false,
    })
  }

  async function downloadWithoutDates(setup: DownloadSetup) {
    const message = downloadMessage({ ...setup, activities: [] })
    const seenAfterDownload = { ...message.seenAfterDownload!, detectFileUpdates: false }
    await browser.sendFromPage({ ...message, seenAfterDownload })
    await vi.waitFor(() => expect(browser.downloads).toHaveLength(1))
    await settle()
  }

  it("has seen the revision that was saved while the dates of files were not compared", async () => {
    await startBackground({ [COURSE_LINK]: seenOn(MONDAY) }, counted)
    await scanFinds(MONDAY)
    await scanWithoutDates([notes])
    moodleHas(TUESDAY)
    await downloadWithoutDates({ listed: [notes] })

    await finish(1)

    expect(storedCourse().lastModifiedHeaders).toEqual({ [notes.href]: TUESDAY })
    expect((await scanFinds(TUESDAY)).resources[0].isUpdated).toBe(false)
    expect(updateCount()).toBe(0)
  })

  it("does not announce a file of a ZIP file that was saved while the dates were not compared", async () => {
    const inFolder = { ...notes, folderArchiveURL: FOLDER_ARCHIVE }
    const archive: FolderResource = { ...folderResource({ href: FOLDER_ARCHIVE }), isInline: true }
    const scanOfFolderFinds = (lastModified: string) =>
      storeScan(COURSE_LINK, {
        items: { resources: [{ ...inFolder, lastModified }], activities: [] },
        hrefsWithUnknownDate: [],
        detectFileUpdates: true,
      })
    await startBackground({ [COURSE_LINK]: seenOn(MONDAY) }, counted)
    await scanOfFolderFinds(MONDAY)
    await scanWithoutDates([inFolder])
    await downloadWithoutDates({ listed: [inFolder], downloaded: [archive] })

    await finish(1)

    expect((await scanOfFolderFinds(TUESDAY)).resources[0].isUpdated).toBe(false)
    expect(storedCourse().lastModifiedHeaders).toEqual({ [notes.href]: TUESDAY })
    expect(updateCount()).toBe(0)
  })

  describe("of a file whose found revision could not be stored at first", () => {
    /** A scan on a site that tells the date of a file only with the file itself. */
    function scanWithoutAnswerAboutDate() {
      return storeScan(COURSE_LINK, {
        items: { resources: [notes], activities: [] },
        hrefsWithUnknownDate: [notes.href],
        detectFileUpdates: true,
      })
    }

    async function failToSaveTuesdayAfterMonday() {
      await startBackground({ [COURSE_LINK]: seenOn(MONDAY) }, counted)
      await scanWithoutAnswerAboutDate()
      moodleHas(TUESDAY)
      await startDownloadOf(MONDAY, "first attempt", 1)
      await browser.interruptDownload(1)
      await settle()
      expect(updateCount()).toBe(1)
    }

    it("has seen the saved revision and nothing of the one that failed before", async () => {
      await failToSaveTuesdayAfterMonday()
      moodleHas(WEDNESDAY)
      failNextWriteOfTrackingData()
      await startDownloadOf(TUESDAY, "second attempt", 2)

      await finish(2)

      expect(storedCourse().lastModifiedHeaders).toEqual({ [notes.href]: WEDNESDAY })
      expect(storedCourse().unseenRevisions).toEqual({})
      expect((await scanWithoutAnswerAboutDate()).resources[0].isUpdated).toBe(false)
      expect(updateCount()).toBe(0)
    })

    it("keeps a revision to be seen that a scan found after it", async () => {
      const thursday = "Thu, 04 Jun 2026 08:00:00 GMT"
      await failToSaveTuesdayAfterMonday()
      moodleHas(WEDNESDAY)
      failNextWriteOfTrackingData()
      await startDownloadOf(TUESDAY, "second attempt", 2)
      await scanFinds(thursday)

      await finish(2)

      expect(storedCourse().lastModifiedHeaders).toEqual({ [notes.href]: WEDNESDAY })
      expect(storedCourse().unseenRevisions).toEqual({ [notes.href]: thursday })
      expect(updateCount()).toBe(1)
    })

    it("announces it when the download fails afterwards", async () => {
      await startBackground({ [COURSE_LINK]: seenOn(MONDAY) }, counted)
      await scanWithoutAnswerAboutDate()
      moodleHas(TUESDAY)
      failNextWriteOfTrackingData()
      await startDownloadOf(MONDAY, "first attempt", 1)

      await browser.interruptDownload(1)
      await settle()

      expect(storedCourse().unseenRevisions).toEqual({ [notes.href]: TUESDAY })
      expect(updateCount()).toBe(1)
    })
  })

  describe("of two files that are saved while a change of the stored data is still pending", () => {
    const slides = fileResource({ href: `${MOODLE}/mod/resource/view.php?id=22`, name: "Slides" })
    const bothSeenOnMonday: CourseData = {
      ...unseen([], []),
      seenResources: [notes.href, slides.href],
      lastModifiedHeaders: { [notes.href]: MONDAY, [slides.href]: MONDAY },
    }
    const answerOnTuesday = (name: string) => ({
      url: `${MOODLE}/pluginfile.php/21/mod_resource/content/2/${name}`,
      contentType: "application/pdf",
      lastModified: TUESDAY,
    })
    const scanOfBoth = (lastModified: string | undefined) =>
      storeScan(COURSE_LINK, {
        items: {
          resources: [
            { ...notes, lastModified },
            { ...slides, lastModified },
          ],
          activities: [],
        },
        hrefsWithUnknownDate: [],
        detectFileUpdates: lastModified !== undefined,
      })

    async function expectBothSeenOnTuesday() {
      expect(storedCourse().lastModifiedHeaders).toEqual({
        [notes.href]: TUESDAY,
        [slides.href]: TUESDAY,
      })
      expect(storedCourse().unseenRevisions).toEqual({})
      const { resources } = await scanOfBoth(TUESDAY)
      expect(resources.map(({ isUpdated }) => isUpdated)).toEqual([false, false])
      expect(updateCount()).toBe(0)
    }

    it("has seen both when the dates of files are not compared", async () => {
      await startBackground({ [COURSE_LINK]: bothSeenOnMonday }, counted)
      await scanOfBoth(MONDAY)
      await scanOfBoth(undefined)
      mockFetch({
        [notes.href]: answerOnTuesday("notes.pdf"),
        [slides.href]: answerOnTuesday("slides.pdf"),
      })
      const message = downloadMessage({ listed: [notes, slides], activities: [] })
      const seenAfterDownload = { ...message.seenAfterDownload!, detectFileUpdates: false }
      await browser.sendFromPage({ ...message, seenAfterDownload })
      await vi.waitFor(() => expect(browser.downloads).toHaveLength(2))
      await settle()
      const releaseWrite = holdBackNextWriteOfTrackingData()

      await browser.completeDownload(1)
      const end = browser.completeDownload(2)
      await settle()
      releaseWrite()
      await end
      await settle()

      await expectBothSeenOnTuesday()
    })

    it("has seen both when the second file is requested after the first one was saved", async () => {
      await startBackground({ [COURSE_LINK]: bothSeenOnMonday }, counted)
      await scanOfBoth(MONDAY)
      let answerRequestOfSlides!: () => void
      const isRequestOfSlidesAnswered = new Promise<void>((resolve) => {
        answerRequestOfSlides = resolve
      })
      mockFetch({
        [notes.href]: answerOnTuesday("notes.pdf"),
        [slides.href]: async () => {
          await isRequestOfSlidesAnswered
          return answerOnTuesday("slides.pdf")
        },
      })
      const releaseWrite = holdBackNextWriteOfTrackingData()
      await browser.sendFromPage(downloadMessage({ listed: [notes, slides], activities: [] }))
      await vi.waitFor(() => expect(browser.downloads).toHaveLength(1))

      await browser.completeDownload(1)
      answerRequestOfSlides()
      await vi.waitFor(() => expect(browser.downloads).toHaveLength(2))
      const end = browser.completeDownload(2)
      await settle()
      releaseWrite()
      await end
      await settle()

      await expectBothSeenOnTuesday()
    })
  })

  it("leaves the revisions alone for a page that does not compare the dates of its files", async () => {
    await startBackground({ [COURSE_LINK]: seenOn(MONDAY) }, counted)
    await scanFinds(MONDAY)
    moodleHas(TUESDAY)
    const message = downloadMessage({ listed: [notes], activities: [] })
    const seenAfterDownload = { ...message.seenAfterDownload!, detectFileUpdates: false }
    await browser.sendFromPage({ ...message, seenAfterDownload })
    await vi.waitFor(() => expect(browser.downloads).toHaveLength(1))
    await settle()

    await browser.interruptDownload(1)
    await settle()

    expect(storedCourse().unseenRevisions).toEqual({})
    expect(updateCount()).toBe(0)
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

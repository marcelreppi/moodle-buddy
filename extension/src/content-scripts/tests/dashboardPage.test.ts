import { DOMParser, parseHTML } from "linkedom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import { type FakeBrowser, createFakeBrowser } from "../../../test/fakeBrowser"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import {
  CourseData,
  DashboardDownloadCourseMessage,
  DashboardScanResultMessage,
  DashboardCourseData,
  DashboardUpdateCourseMessage,
  DownloadMessage,
  DownloadProgressMessage,
  Message,
} from "types"

function isDashboardScanResult(
  message: Message | undefined
): message is DashboardScanResultMessage {
  return message !== undefined && "courses" in message
}

const origin = "https://moodle.example.edu"
function courseLink(id: number): string {
  return `${origin}/course/view.php?id=${id}`
}

const courseLinks = [1, 2].map(courseLink)
const linksOfTwoCourses = `
  <div data-region="courses-view" data-grouping="all"></div>
  ${courseLinks.map((link) => `<a href="${link}">Course</a>`).join("")}`

function coursePage(id: number): string {
  return `
    <html><body class="format-weeks">
      <div class="page-header-headings"><h1>Course ${id}</h1></div>
      <main id="region-main">
        <li id="module-${id}" class="activity resource">
          <a href="${origin}/mod/resource/view.php?id=${id}">
            <span class="instancename">Notes ${id}</span>
          </a>
        </li>
      </main>
    </body></html>`
}

const FILE_VIEW_PATH = "/mod/resource/view.php"

interface MoodleSetup {
  failingCourses?: number[]
  coursePages?: Record<number, string>
  lastModifiedByHref?: Record<string, string>
}

/**
 * Answers requests like Moodle does: a course link with the page of the course, the link of a
 * file with the file. While the student is logged out, it answers a file with its login page.
 */
function createMoodle(setup: MoodleSetup) {
  const moodle = {
    lastModifiedByHref: { ...setup.lastModifiedByHref },
    isLoggedOut: false,
    /** Some sites tell the date of a file only with the file itself. */
    isDateOnlySentWithFile: false,
    requests: [] as { link: string; method: string }[],
    /** Requests for the date of a file wait for this, like on a slow connection. */
    dateRequestsMayBeAnswered: Promise.resolve(),
    async fetch(link: string, init?: RequestInit) {
      const method = init?.method ?? "GET"
      moodle.requests.push({ link, method })
      const url = new URL(link)
      const id = Number(url.searchParams.get("id"))
      const isFile = url.pathname === FILE_VIEW_PATH
      if (!isFile) {
        if (setup.failingCourses?.includes(id)) {
          throw new TypeError("Failed to fetch")
        }
        return {
          url: link,
          headers: new Headers(),
          text: async () => setup.coursePages?.[id] ?? coursePage(id),
        }
      }

      if (method === "HEAD") {
        await moodle.dateRequestsMayBeAnswered
      }
      const headers = new Headers({ "content-type": "application/pdf" })
      const lastModified = moodle.lastModifiedByHref[link]
      const isDateWithheld = method === "HEAD" && moodle.isDateOnlySentWithFile
      if (lastModified !== undefined && !isDateWithheld) {
        headers.set("last-modified", lastModified)
      }
      const fileAnswer = {
        url: `${origin}/pluginfile.php/${id}/mod_resource/content/1/file-${id}.pdf`,
        headers,
      }
      const loginPageAnswer = {
        url: `${origin}/login/index.php`,
        headers: new Headers({ "content-type": "text/html" }),
      }
      return {
        ...(moodle.isLoggedOut ? loginPageAnswer : fileAnswer),
        ok: true,
        status: 200,
        body: { cancel: async () => undefined },
        text: async () => "",
      }
    },
  }
  return moodle
}

/**
 * Loads the dashboard content script on a dashboard and lets its scan finish, next to the
 * background script that downloads and stores what was seen. The dashboard links two courses
 * unless other main content is given.
 * Returns what the scripts sent and a way to send the page a message from the popup.
 */
async function openDashboard(
  setup: MoodleSetup & {
    storedOptions?: typeof defaultExtensionOptions
    courseData?: Record<string, unknown>
    storedValues?: Record<string, unknown>
    mainContent?: string
    /** Called before the page starts its scan. */
    prepare?: (browser: FakeBrowser) => void
  }
) {
  const browser = createFakeBrowser({
    ...setup.storedValues,
    courseData: setup.courseData ?? {},
    ...(setup.storedOptions && { options: setup.storedOptions }),
  })
  const moodle = createMoodle(setup)
  const { sent } = browser

  vi.stubGlobal("chrome", browser.chrome)
  vi.stubGlobal(
    "document",
    parseHTML(`
      <html><head><script>M.cfg = {"theme":"boost","sesskey":"private"};</script></head>
      <body class="format-site"><div id="region-main">
        ${setup.mainContent ?? linksOfTwoCourses}
      </div></body></html>
    `).document
  )
  vi.stubGlobal("location", { href: `${origin}/my/` })
  vi.stubGlobal("getComputedStyle", () => ({ display: "block" }))
  vi.stubGlobal("DOMParser", DOMParser)
  vi.stubGlobal("fetch", vi.fn(moodle.fetch))

  setup.prepare?.(browser)
  await import("../../background-scripts/downloader")
  await import("../dashboardPage")
  // The scan waits two seconds for the dashboard to finish loading
  await vi.advanceTimersByTimeAsync(3000)

  /** Lets everything happen that the scripts started, and returns what they sent meanwhile. */
  async function sentWhile(action: () => Promise<unknown>): Promise<Message[]> {
    const before = sent.length
    await action()
    await vi.advanceTimersByTimeAsync(1000)
    return sent.slice(before)
  }

  return {
    sent,
    browser,
    moodle,
    storedCourseData(link: string): CourseData {
      return browser.storage().courseData[link]
    },
    openPopup(): Promise<Message[]> {
      return sentWhile(() => browser.sendFromPopup({ command: COMMANDS.INIT_SCAN }))
    },
    /** Sends a message from the popup and returns what the scripts sent in the next second. */
    send(message: Message): Promise<Message[]> {
      return sentWhile(() => browser.sendFromPopup(message))
    },
    /** Lets the browser finish downloads and returns what the scripts sent in the next second. */
    saveDownloads(...ids: number[]): Promise<Message[]> {
      return sentWhile(() => Promise.all(ids.map((id) => browser.completeDownload(id))))
    },
    failDownloads(...ids: number[]): Promise<Message[]> {
      return sentWhile(() => Promise.all(ids.map((id) => browser.interruptDownload(id))))
    },
    downloadedHrefs(): string[] {
      return browser.downloads.map((download) => download.url)
    },
  }
}

const SEEN_FILE = `${origin}/mod/resource/view.php?id=11`
const NEW_FILE = `${origin}/mod/resource/view.php?id=12`
const UPDATED_FILE = `${origin}/mod/resource/view.php?id=13`
const REAPPEARED_FILE = `${origin}/mod/resource/view.php?id=14`
const ADDED_FILE = `${origin}/mod/resource/view.php?id=16`
const ADDED_FORUM = `${origin}/mod/forum/view.php?id=17`
const NEW_ACTIVITY = `${origin}/mod/forum/view.php?id=15`
const FILES_OF_COURSE = [SEEN_FILE, NEW_FILE, UPDATED_FILE, REAPPEARED_FILE]
const DATE_AT_LAST_VISIT = "Mon, 01 Jun 2026 08:00:00 GMT"
const DATE_NOW = "Tue, 02 Jun 2026 08:00:00 GMT"
const DATE_BEFORE_LAST_VISIT = "Sun, 31 May 2026 08:00:00 GMT"

function fileModule(href: string, name: string): string {
  return `
    <li id="module-${new URL(href).searchParams.get("id")}" class="activity resource">
      <a href="${href}"><span class="instancename">${name}</span></a>
    </li>`
}

const COURSE_WITH_EVERY_KIND_OF_UPDATE = `
  <html><body class="format-weeks">
    <div class="page-header-headings"><h1>Course 1</h1></div>
    <main id="region-main">
      ${fileModule(SEEN_FILE, "Seen file")}
      ${fileModule(NEW_FILE, "New file")}
      ${fileModule(UPDATED_FILE, "Updated file")}
      ${fileModule(REAPPEARED_FILE, "Reappeared file")}
      <li id="module-15" class="activity forum">
        <a href="${NEW_ACTIVITY}"><span class="instancename">New forum</span></a>
      </li>
    </main>
  </body></html>`

/**
 * Opens a dashboard whose first course has a seen, a new, an updated and a reappeared file and a
 * new activity.
 */
async function openDashboardWithEveryKindOfUpdate(storedDates: Record<string, string> = {}) {
  const dashboard = await openDashboard({
    storedOptions: { ...defaultExtensionOptions, detectFileUpdates: true },
    coursePages: { 1: COURSE_WITH_EVERY_KIND_OF_UPDATE },
    lastModifiedByHref: {
      [SEEN_FILE]: DATE_AT_LAST_VISIT,
      [NEW_FILE]: DATE_NOW,
      [UPDATED_FILE]: DATE_NOW,
      [REAPPEARED_FILE]: DATE_AT_LAST_VISIT,
    },
    courseData: {
      [courseLinks[0]]: {
        seenResources: [SEEN_FILE, UPDATED_FILE],
        newResources: [],
        missingResources: [REAPPEARED_FILE],
        seenActivities: [],
        newActivities: [],
        lastModifiedHeaders: {
          [SEEN_FILE]: DATE_AT_LAST_VISIT,
          [UPDATED_FILE]: DATE_AT_LAST_VISIT,
          ...storedDates,
        },
      },
    },
  })
  await dashboard.openPopup()
  return dashboard
}

function failNextWriteOfUpdateCounts(browser: FakeBrowser) {
  const { set } = browser.chrome.storage.local
  const write = set.getMockImplementation()
  let hasFailed = false
  set.mockImplementation(async (items) => {
    if (!hasFailed && "nUpdatesByCourseLink" in items) {
      hasFailed = true
      throw new Error("The storage is full")
    }
    await write?.(items)
  })
}

function downloadOfFirstCourse(
  command: DashboardDownloadCourseMessage["command"]
): DashboardDownloadCourseMessage {
  return { command, link: courseLinks[0] }
}

type Dashboard = Awaited<ReturnType<typeof openDashboard>>

/** Clicks a download of the first course and returns what the downloader is asked to do. */
async function startDownloadOfFirstCourse(
  dashboard: Dashboard,
  command: DashboardDownloadCourseMessage["command"]
): Promise<DownloadMessage> {
  const messages = await dashboard.send(downloadOfFirstCourse(command))
  const download = messages.find(
    (message): message is DownloadMessage => message.command === COMMANDS.DOWNLOAD
  )
  if (!download) {
    throw new Error("The page did not ask for a download")
  }
  return download
}

function fileOfDownload(href: string): string {
  const id = new URL(href).searchParams.get("id")
  return `${origin}/pluginfile.php/${id}/mod_resource/content/1/file-${id}.pdf`
}

function endOfDownload(messages: Message[]): DownloadProgressMessage | undefined {
  return messages.find(
    (message): message is DownloadProgressMessage =>
      message.command === COMMANDS.DOWNLOAD_PROGRESS && (message as DownloadProgressMessage).isDone
  )
}

function commandsOf(messages: Message[]): string[] {
  return messages.map((message) => message.command)
}

function courseUpdateOf(messages: Message[]): DashboardUpdateCourseMessage | undefined {
  return messages.find(
    (message): message is DashboardUpdateCourseMessage =>
      message.command === COMMANDS.DASHBOARD_UPDATE_COURSE
  )
}

/** The addresses of the files and activities that the card of the course still announces. */
function announcedHrefs(update: DashboardUpdateCourseMessage | undefined): string[] {
  const items = [...(update?.course.resources ?? []), ...(update?.course.activities ?? [])]
  return items
    .filter((item) => item.isNew || item.isUpdated || item.isReappeared)
    .map((i) => i.href)
}

function scannedCourseNames(messages: Message[]): string[] | undefined {
  const result = messages.find((message) => message.command === COMMANDS.SCAN_RESULT)
  return (result as { courses?: { name: string }[] } | undefined)?.courses?.map((c) => c.name)
}

function scannedCoursesOf(messages: Message[]): DashboardCourseData[] {
  const result = messages.find((message) => message.command === COMMANDS.SCAN_RESULT)
  if (!isDashboardScanResult(result)) {
    throw new Error("The page did not send the courses of the dashboard")
  }
  return result.courses
}

describe("dashboard scan", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("scans the courses linked on the dashboard", async () => {
    const dashboard = await openDashboard({ storedOptions: defaultExtensionOptions })

    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(["Course 1", "Course 2"])
  })

  it("scans the visible course links inside and outside the course overview", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      mainContent: `
        <div data-region="recentlyaccessedcourses-view">
          <a href="${courseLink(3)}">Course</a>
        </div>
        <div data-region="myoverview">
          <div data-region="courses-view" data-grouping="all">
            <div data-region="paged-content-page" hidden>
              <div data-region="course-content"><a href="${courseLink(1)}">Course</a></div>
            </div>
            <div data-region="paged-content-page">
              <div data-region="course-content"><a href="${courseLink(2)}">Course</a></div>
            </div>
          </div>
        </div>`,
    })

    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(["Course 3", "Course 2"])
  })

  it("scans with the default options when no options are stored yet", async () => {
    const dashboard = await openDashboard({ storedOptions: undefined })

    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(["Course 1", "Course 2"])
  })

  it("repeats the scan only after the overview settings have changed", async () => {
    const dashboard = await openDashboard({ storedOptions: defaultExtensionOptions })
    const settings = document.querySelector<HTMLElement>("[data-region='courses-view']")!

    const messagesBeforeChange = await dashboard.openPopup()
    settings.dataset.grouping = "favourites"
    const messagesAfterChange = await dashboard.openPopup()
    await vi.advanceTimersByTimeAsync(3000)
    const messagesAfterRepeatedScan = await dashboard.openPopup()

    expect(scannedCourseNames(messagesBeforeChange)).toEqual(["Course 1", "Course 2"])
    expect(scannedCourseNames(messagesAfterChange)).toBeUndefined()
    expect(messagesAfterChange).toContainEqual(
      expect.objectContaining({ command: COMMANDS.SCAN_IN_PROGRESS })
    )
    expect(scannedCourseNames(messagesAfterRepeatedScan)).toEqual(["Course 1", "Course 2"])
  })

  it("shows the courses that could be scanned when another course fails", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      failingCourses: [1],
    })

    const messages = await dashboard.openPopup()

    expect(dashboard.sent.find((message) => message.command === COMMANDS.LOG)).toEqual({
      command: COMMANDS.LOG,
      logData: {
        errorMessage: "Failed to fetch",
        url: courseLinks[0],
        page: "dashboard",
        moodleTheme: "boost",
      },
    })
    expect(messages.map((message) => message.command)).not.toContain(COMMANDS.ERROR_VIEW)
    expect(scannedCourseNames(messages)).toEqual(["Course 2"])
  })

  it("shows the error view when no course could be scanned", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      failingCourses: [1, 2],
    })

    const messages = await dashboard.openPopup()

    expect(messages.map((message) => message.command)).toEqual([COMMANDS.ERROR_VIEW])
  })

  it("tells the popup that a downloaded course has no new files any more", async () => {
    // Course 1 was scanned before, when it had no files yet
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      courseData: {
        [courseLinks[0]]: {
          seenResources: [],
          newResources: [],
          seenActivities: [],
          newActivities: [],
        },
      },
    })
    const messagesOfScan = await dashboard.openPopup()
    const scanResult = messagesOfScan.find((message) => message.command === COMMANDS.SCAN_RESULT)
    if (!isDashboardScanResult(scanResult)) {
      throw new Error("The first scan result does not list the dashboard courses")
    }
    expect(scanResult.courses[0].resources.map((r) => r.isNew)).toEqual([true])

    const download = await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_COURSE)
    const update = courseUpdateOf(await dashboard.saveDownloads(1))

    expect(download).toMatchObject({ diagnostics: { courseFormat: "weeks" } })
    expect(update).toMatchObject({ isAfterDownload: true, course: { link: courseLinks[0] } })
    expect(update?.course.resources.map((r) => r.isNew)).toEqual([false])
  })

  it("downloads only the new and updated files of a course and keeps the other updates", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()

    const download = await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_NEW)
    const messages = await dashboard.saveDownloads(1, 2)

    expect(download).toMatchObject({
      id: `${COMMANDS.DASHBOARD_DOWNLOAD_NEW}_${courseLinks[0]}`,
      courseLink: courseLinks[0],
      courseName: "Course 1",
      options: { ...defaultExtensionOptions, detectFileUpdates: true },
      seenAfterDownload: { seenActivityHrefs: [NEW_ACTIVITY] },
    })
    expect(download.resources.map((r) => r.href)).toEqual([NEW_FILE, UPDATED_FILE])
    expect(download.seenAfterDownload?.items.resources.map((r) => r.href)).toEqual(FILES_OF_COURSE)
    expect(dashboard.downloadedHrefs()).toEqual([NEW_FILE, UPDATED_FILE].map(fileOfDownload))
    expect(endOfDownload(messages)).toMatchObject({ completed: 2, errors: 0 })
    expect(announcedHrefs(courseUpdateOf(messages))).toEqual([REAPPEARED_FILE])
    expect(dashboard.storedCourseData(courseLinks[0])).toMatchObject({
      seenResources: expect.arrayContaining(FILES_OF_COURSE),
      newResources: [],
      reappearedResources: [REAPPEARED_FILE],
      seenActivities: [NEW_ACTIVITY],
      newActivities: [],
      lastModifiedHeaders: { [UPDATED_FILE]: DATE_NOW },
    })
  })

  it("downloads every file of a course and keeps no update", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()

    const download = await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_COURSE)
    const messages = await dashboard.saveDownloads(1, 2, 3, 4)

    expect(download).toMatchObject({
      id: `${COMMANDS.DASHBOARD_DOWNLOAD_COURSE}_${courseLinks[0]}`,
      courseLink: courseLinks[0],
      courseName: "Course 1",
      options: { ...defaultExtensionOptions, detectFileUpdates: true },
    })
    expect(download.resources.map((r) => r.href)).toEqual(FILES_OF_COURSE)
    expect(announcedHrefs(courseUpdateOf(messages))).toEqual([])
    const storedCourseData = dashboard.storedCourseData(courseLinks[0])
    expect(storedCourseData).toMatchObject({
      seenResources: expect.arrayContaining(FILES_OF_COURSE),
      newResources: [],
      seenActivities: [NEW_ACTIVITY],
      newActivities: [],
      lastModifiedHeaders: { [UPDATED_FILE]: DATE_NOW },
    })
    expect(storedCourseData.reappearedResources).toBeUndefined()
  })

  it("marks the activities at the click, but no file before it is saved", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()

    await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_COURSE)

    expect(dashboard.storedCourseData(courseLinks[0])).toMatchObject({
      newResources: [NEW_FILE],
      reappearedResources: [REAPPEARED_FILE],
      seenActivities: [NEW_ACTIVITY],
      newActivities: [],
      lastModifiedHeaders: { [UPDATED_FILE]: DATE_AT_LAST_VISIT },
    })
    expect(courseUpdateOf(dashboard.sent)).toBeUndefined()
  })

  it("keeps announcing the files of a course download that were not saved", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()

    await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_COURSE)
    await dashboard.saveDownloads(1, 3)
    const messages = await dashboard.failDownloads(2, 4)

    expect(endOfDownload(messages)).toMatchObject({ completed: 2, errors: 2 })
    expect(announcedHrefs(courseUpdateOf(messages))).toEqual([NEW_FILE, REAPPEARED_FILE])
    expect(dashboard.storedCourseData(courseLinks[0])).toMatchObject({
      newResources: [NEW_FILE],
      reappearedResources: [REAPPEARED_FILE],
      seenActivities: [NEW_ACTIVITY],
      newActivities: [],
      lastModifiedHeaders: { [UPDATED_FILE]: DATE_NOW },
    })
  })

  it("keeps announcing every file, but not the activities, when no file was saved", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()

    await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_NEW)
    const messages = await dashboard.failDownloads(1, 2)

    expect(announcedHrefs(courseUpdateOf(messages))).toEqual([
      NEW_FILE,
      UPDATED_FILE,
      REAPPEARED_FILE,
    ])
    expect(dashboard.storedCourseData(courseLinks[0])).toMatchObject({
      newResources: [NEW_FILE],
      seenActivities: [NEW_ACTIVITY],
      lastModifiedHeaders: { [UPDATED_FILE]: DATE_AT_LAST_VISIT },
    })
  })

  it("keeps announcing an updated file that failed because the student was logged out", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()
    dashboard.moodle.isLoggedOut = true
    const requestsBeforeDownload = dashboard.moodle.requests.length

    await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_NEW)
    await vi.advanceTimersByTimeAsync(1000)

    const update = courseUpdateOf(dashboard.sent)
    expect(endOfDownload(dashboard.sent)).toMatchObject({ completed: 0, errors: 2 })
    expect(announcedHrefs(update)).toEqual([NEW_FILE, UPDATED_FILE, REAPPEARED_FILE])
    expect(update?.course.resources.find((r) => r.href === UPDATED_FILE)?.isUpdated).toBe(true)
    // Moodle would not tell the date of a file now, so it is not asked for it
    const requestsSinceDownload = dashboard.moodle.requests.slice(requestsBeforeDownload)
    expect(requestsSinceDownload.map((request) => request.method)).toEqual(["GET", "GET"])
  })

  it("does not announce a saved file as updated when Moodle had a newer revision of it", async () => {
    const dateOfSavedRevision = "Wed, 03 Jun 2026 08:00:00 GMT"
    const dashboard = await openDashboardWithEveryKindOfUpdate()
    dashboard.moodle.lastModifiedByHref[UPDATED_FILE] = dateOfSavedRevision

    await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_NEW)
    const messages = await dashboard.saveDownloads(1, 2)

    expect(announcedHrefs(courseUpdateOf(messages))).toEqual([REAPPEARED_FILE])
    expect(dashboard.storedCourseData(courseLinks[0]).lastModifiedHeaders).toMatchObject({
      [UPDATED_FILE]: dateOfSavedRevision,
    })
  })

  it("leaves a file that is back to the full download, also when it has changed meanwhile", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate({
      [REAPPEARED_FILE]: DATE_BEFORE_LAST_VISIT,
    })
    const [courseAtFirst] = scannedCoursesOf(await dashboard.openPopup())
    const reappearedFile = courseAtFirst.resources.find((r) => r.href === REAPPEARED_FILE)
    expect(reappearedFile).toMatchObject({ isReappeared: true, isUpdated: false, isNew: false })

    const download = await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_NEW)
    const messages = await dashboard.saveDownloads(1, 2)

    expect(download.resources.map((r) => r.href)).toEqual([NEW_FILE, UPDATED_FILE])
    expect(announcedHrefs(courseUpdateOf(messages))).toEqual([REAPPEARED_FILE])
    expect(dashboard.storedCourseData(courseLinks[0]).reappearedResources).toEqual([
      REAPPEARED_FILE,
    ])
  })

  it("forgets that a changed file is back once the course is marked as seen", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate({
      [REAPPEARED_FILE]: DATE_BEFORE_LAST_VISIT,
    })

    await dashboard.send({ command: COMMANDS.MARK_AS_SEEN, link: courseLinks[0] } as Message)
    const [course] = scannedCoursesOf(await dashboard.openPopup())

    expect(announcedHrefs({ course } as DashboardUpdateCourseMessage)).toEqual([])
  })

  it("keeps a file as seen that was saved while a scan of the dashboard was running", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()
    await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_NEW)
    let answerDateRequests!: () => void
    dashboard.moodle.dateRequestsMayBeAnswered = new Promise((resolve) => {
      answerDateRequests = resolve
    })
    // The student changes the overview, so the dashboard is scanned again
    document.querySelector<HTMLElement>("[data-region='courses-view']")!.dataset.grouping = "all2"
    await dashboard.openPopup()
    await vi.advanceTimersByTimeAsync(3000)

    await dashboard.saveDownloads(1, 2)
    expect(dashboard.storedCourseData(courseLinks[0]).seenResources).toContain(NEW_FILE)
    answerDateRequests()
    await vi.advanceTimersByTimeAsync(3000)

    expect(dashboard.storedCourseData(courseLinks[0])).toMatchObject({
      seenResources: expect.arrayContaining(FILES_OF_COURSE),
      newResources: [],
      lastModifiedHeaders: { [UPDATED_FILE]: DATE_NOW },
    })
    const [course] = scannedCoursesOf(await dashboard.openPopup())
    expect(announcedHrefs({ course } as DashboardUpdateCourseMessage)).toEqual([REAPPEARED_FILE])
  })

  it("keeps the saved files of two courses whose downloads end at the same time", async () => {
    const neverScanned = {
      seenResources: [],
      newResources: [],
      seenActivities: [],
      newActivities: [],
    }
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      courseData: { [courseLinks[0]]: neverScanned, [courseLinks[1]]: neverScanned },
    })
    await dashboard.openPopup()
    await dashboard.send({
      command: COMMANDS.DASHBOARD_DOWNLOAD_NEW,
      link: courseLinks[0],
    } as Message)
    await dashboard.send({
      command: COMMANDS.DASHBOARD_DOWNLOAD_NEW,
      link: courseLinks[1],
    } as Message)

    await dashboard.saveDownloads(1, 2)

    expect(dashboard.storedCourseData(courseLinks[0]).newResources).toEqual([])
    expect(dashboard.storedCourseData(courseLinks[1]).newResources).toEqual([])
    const courses = scannedCoursesOf(await dashboard.openPopup())
    expect(courses.flatMap((course) => course.resources).map((r) => r.isNew)).toEqual([
      false,
      false,
    ])
  })

  it("ignores the end of a download of a course that the dashboard does not show", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()

    const messages = await dashboard.send({
      command: COMMANDS.DOWNLOAD_MARKED_AS_SEEN,
      pageLink: courseLink(99),
    } as Message)

    expect(messages).toEqual([])
  })

  it("keeps what another tab has seen of the course while its files were downloaded", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()
    const download = await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_NEW)
    const { resources, activities } = download.seenAfterDownload!.items
    const { chromePageStorage } = await import("../../tracking/pageStorage")

    // A file and a forum were added to the course, and its page in another tab marks all as seen
    const pageInOtherTab = await chromePageStorage.trackScan(courseLinks[0], {
      items: {
        resources: [...resources, { ...resources[0], href: ADDED_FILE }],
        activities: [...activities, { ...activities[0], href: ADDED_FORUM }],
      },
      hrefsWithUnknownDate: [],
      detectFileUpdates: true,
    })
    await chromePageStorage.markAsSeen(courseLinks[0], {
      items: pageInOtherTab,
    })
    await dashboard.saveDownloads(1, 2)

    const stored = dashboard.storedCourseData(courseLinks[0])
    expect(stored.seenResources).toContain(ADDED_FILE)
    expect(stored.seenActivities).toContain(ADDED_FORUM)
    expect(stored.missingResources ?? []).toEqual([])
    expect(stored.missingActivities ?? []).toEqual([])
  })

  it("stores nothing for a course whose data was cleared while its files were downloaded", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()
    await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_NEW)

    dashboard.browser.setStorage({ courseData: {} })
    await dashboard.saveDownloads(1)
    const messages = await dashboard.failDownloads(2)

    expect(endOfDownload(messages)).toMatchObject({ completed: 1, errors: 1 })
    expect(dashboard.browser.storage().courseData).toEqual({})
  })

  it("does not bring back the updates of a course that another tab has marked as seen", async () => {
    const nothingSeen = {
      seenResources: [],
      newResources: [],
      seenActivities: [],
      newActivities: [],
    }
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      courseData: { [courseLinks[0]]: nothingSeen, [courseLinks[1]]: nothingSeen },
    })
    const courses = scannedCoursesOf(await dashboard.openPopup())
    expect(dashboard.browser.storage().nUpdatesByCourseLink).toEqual({
      [courseLinks[0]]: 1,
      [courseLinks[1]]: 1,
    })
    const { chromePageStorage } = await import("../../tracking/pageStorage")

    await chromePageStorage.markAsSeen(courseLinks[1], {
      items: courses[1],
    })
    await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_NEW)
    await dashboard.saveDownloads(1)

    expect(dashboard.browser.storage()).toMatchObject({
      nUpdates: 0,
      nUpdatesByCourseLink: { [courseLinks[0]]: 0, [courseLinks[1]]: 0 },
    })
  })

  it("scans again at the next request of the popup when the counted courses could not be stored", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      prepare: failNextWriteOfUpdateCounts,
    })
    expect(commandsOf(dashboard.sent)).not.toContain(COMMANDS.SCAN_RESULT)

    await dashboard.openPopup()
    await vi.advanceTimersByTimeAsync(3000)

    expect(scannedCourseNames(dashboard.sent)).toEqual(["Course 1", "Course 2"])
    expect(commandsOf(await dashboard.openPopup())).toEqual([COMMANDS.SCAN_RESULT])
  })

  it("scans again at the next request of the popup when the scan of a course could not be stored", async () => {
    const watchedBefore = [courseLink(7)]
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      storedValues: { overviewCourseLinks: watchedBefore },
      prepare: (browser) => browser.cutNextConnection(),
    })
    expect(commandsOf(dashboard.sent)).not.toContain(COMMANDS.SCAN_RESULT)
    expect(dashboard.browser.storage().overviewCourseLinks).toEqual(watchedBefore)

    await dashboard.openPopup()
    await vi.advanceTimersByTimeAsync(3000)

    expect(scannedCourseNames(dashboard.sent)).toEqual(["Course 1", "Course 2"])
    expect(dashboard.browser.storage().overviewCourseLinks).toEqual(courseLinks)
    expect(commandsOf(await dashboard.openPopup())).toEqual([COMMANDS.SCAN_RESULT])
  })

  it.each([{ isDateOnlySentWithFile: false }, { isDateOnlySentWithFile: true }])(
    "forgets an update that a failed download found once the course is marked as seen, date only with the file: $isDateOnlySentWithFile",
    async ({ isDateOnlySentWithFile }) => {
      const dateOfChangedFile = "Wed, 03 Jun 2026 08:00:00 GMT"
      const dashboard = await openDashboardWithEveryKindOfUpdate()
      dashboard.moodle.isDateOnlySentWithFile = isDateOnlySentWithFile
      dashboard.moodle.lastModifiedByHref[SEEN_FILE] = dateOfChangedFile
      await startDownloadOfFirstCourse(dashboard, COMMANDS.DASHBOARD_DOWNLOAD_COURSE)
      const messages = await dashboard.failDownloads(1, 2, 3, 4)
      expect(announcedHrefs(courseUpdateOf(messages))).toContain(SEEN_FILE)

      await dashboard.send({ command: COMMANDS.MARK_AS_SEEN, link: courseLinks[0] } as Message)

      expect(dashboard.storedCourseData(courseLinks[0]).unseenRevisions).toEqual({})
      expect(dashboard.browser.storage().nUpdatesByCourseLink[courseLinks[0]]).toBe(0)
    }
  )

  it("keeps the number of updates of a course that could not be read this time", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      failingCourses: [1],
      storedValues: {
        nUpdates: 5,
        nUpdatesByCourseLink: { [courseLinks[0]]: 2, [courseLink(99)]: 3 },
      },
    })

    expect(dashboard.browser.storage()).toMatchObject({
      nUpdates: 2,
      nUpdatesByCourseLink: { [courseLinks[0]]: 2, [courseLinks[1]]: 0 },
    })
    expect(Object.keys(dashboard.browser.storage().nUpdatesByCourseLink)).toHaveLength(2)
  })

  it("counts the courses that the dashboard shows and no longer a course that it lost", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      courseData: {},
      storedValues: {
        nUpdates: 5,
        nUpdatesByCourseLink: { [courseLinks[0]]: 2, [courseLink(99)]: 3 },
      },
    })

    expect(dashboard.browser.storage()).toMatchObject({
      nUpdates: 0,
      nUpdatesByCourseLink: { [courseLinks[0]]: 0, [courseLinks[1]]: 0 },
    })
    expect(Object.keys(dashboard.browser.storage().nUpdatesByCourseLink)).toEqual(courseLinks)
  })
})

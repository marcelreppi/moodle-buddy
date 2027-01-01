import { DOMParser, parseHTML } from "linkedom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import {
  CourseData,
  DashboardDownloadCourseMessage,
  DashboardScanResultMessage,
  DashboardUpdateCourseMessage,
  DownloadMessage,
  DownloadFinishedMessage,
  MarkAsSeenMessage,
  Message,
  SetBadgeMessage,
  UpdateCountByCourseLink,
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

/**
 * Loads the dashboard content script on a dashboard and lets its scan finish. The dashboard
 * links two courses unless other main content is given.
 * Returns what the script sent and a way to send it a message from the popup.
 */
async function openDashboard(setup: {
  storedOptions?: typeof defaultExtensionOptions
  failingCourses?: number[]
  courseData?: Record<string, unknown>
  mainContent?: string
  coursePages?: Record<number, string>
  lastModifiedByHref?: Record<string, string>
}) {
  const local: Record<string, unknown> = {
    courseData: setup.courseData ?? {},
    options: setup.storedOptions,
  }
  const sent: Message[] = []
  const listeners: ((message: Message) => unknown)[] = []

  vi.stubGlobal("chrome", {
    runtime: {
      sendMessage: vi.fn((message: Message) => sent.push(message)),
      onMessage: {
        addListener: (listener: (message: Message) => unknown) => listeners.push(listener),
      },
    },
    storage: {
      local: {
        get: vi.fn(async (key?: string) => (key ? { [key]: local[key] } : local)),
        set: vi.fn(async (items: Record<string, unknown>) => Object.assign(local, items)),
      },
    },
  })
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
  const fetchMock = vi.fn(async (link: string) => {
    const id = Number(new URL(link).searchParams.get("id"))
    if (setup.failingCourses?.includes(id)) throw new TypeError("Failed to fetch")
    return {
      url: link,
      headers: { get: () => setup.lastModifiedByHref?.[link] ?? null },
      text: async () => setup.coursePages?.[id] ?? coursePage(id),
    }
  })
  vi.stubGlobal("fetch", fetchMock)

  const { default: LoadedCoursePage } = await import("../../models/CoursePage")
  await import("../dashboardPage")
  // The scan waits two seconds for the dashboard to finish loading
  await vi.advanceTimersByTimeAsync(3000)

  return {
    sent,
    fetchMock,
    CoursePage: LoadedCoursePage,
    storedCourseData(link: string): CourseData {
      return (local.courseData as Record<string, CourseData>)[link]
    },
    storedUpdateCounts(): {
      nUpdates: number | undefined
      nUpdatesByCourseLink: UpdateCountByCourseLink | undefined
    } {
      return {
        nUpdates: local.nUpdates as number | undefined,
        nUpdatesByCourseLink: local.nUpdatesByCourseLink as UpdateCountByCourseLink | undefined,
      }
    },
    async openPopup(): Promise<Message[]> {
      const before = sent.length
      await Promise.all(listeners.map((listener) => listener({ command: COMMANDS.INIT_SCAN })))
      return sent.slice(before)
    },
    /** Sends a message from the popup and returns what the script sent in the next second. */
    async send(message: Message): Promise<Message[]> {
      const before = sent.length
      await Promise.all(listeners.map((listener) => listener(message)))
      await vi.advanceTimersByTimeAsync(1000)
      return sent.slice(before)
    },
  }
}

const SEEN_FILE = `${origin}/mod/resource/view.php?id=11`
const NEW_FILE = `${origin}/mod/resource/view.php?id=12`
const UPDATED_FILE = `${origin}/mod/resource/view.php?id=13`
const REAPPEARED_FILE = `${origin}/mod/resource/view.php?id=14`
const NEW_ACTIVITY = `${origin}/mod/forum/view.php?id=15`
const FILES_OF_COURSE = [SEEN_FILE, NEW_FILE, UPDATED_FILE, REAPPEARED_FILE]
const DATE_AT_LAST_VISIT = "Mon, 01 Jun 2026 08:00:00 GMT"
const DATE_NOW = "Tue, 02 Jun 2026 08:00:00 GMT"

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
async function openDashboardWithEveryKindOfUpdate() {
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
        },
      },
    },
  })
  await dashboard.openPopup()
  return dashboard
}

function downloadOfFirstCourse(
  command: DashboardDownloadCourseMessage["command"]
): DashboardDownloadCourseMessage {
  return { command, link: courseLinks[0] }
}

function markAsSeenMessage(link: string): MarkAsSeenMessage {
  return { command: COMMANDS.MARK_AS_SEEN, link }
}

async function downloadSuccessfully(
  dashboard: Awaited<ReturnType<typeof openDashboard>>,
  request: DashboardDownloadCourseMessage
) {
  const messages = await dashboard.send(request)
  const download = downloadOf(messages)
  if (!download?.listedResources) throw new Error("Missing resources for download")
  const { markDownloadedResources } =
    await import("../../background-scripts/markDownloadedResources")
  const savedHrefs = await markDownloadedResources(
    download.courseLink,
    download.listedResources,
    download.resources
  )
  const result: DownloadFinishedMessage = {
    command: COMMANDS.DOWNLOAD_FINISHED,
    courseLink: download.courseLink,
    savedHrefs,
  }
  return [...messages, ...(await dashboard.send(result))]
}

const COMMANDS_OF_A_DOWNLOAD = [
  COMMANDS.DOWNLOAD,
  COMMANDS.SET_BADGE,
  COMMANDS.DASHBOARD_UPDATE_COURSE,
]

function commandsOf(messages: Message[]): string[] {
  return messages.map((message) => message.command)
}

function downloadOf(messages: Message[]): DownloadMessage | undefined {
  return messages.find(
    (message): message is DownloadMessage => message.command === COMMANDS.DOWNLOAD
  )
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

function badgeMessagesOf(messages: Message[]): SetBadgeMessage[] {
  return messages.filter(
    (message): message is SetBadgeMessage => message.command === COMMANDS.SET_BADGE
  )
}

function scannedCourses(messages: Message[]): DashboardScanResultMessage["courses"] | undefined {
  const result = messages.find(isDashboardScanResult)
  return result?.courses
}

function scannedCourseNames(messages: Message[]): string[] | undefined {
  return scannedCourses(messages)?.map((c) => c.name)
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

    const messages = await downloadSuccessfully(
      dashboard,
      downloadOfFirstCourse(COMMANDS.DASHBOARD_DOWNLOAD_COURSE)
    )

    expect(messages.find((message) => message.command === COMMANDS.DOWNLOAD)).toMatchObject({
      diagnostics: { courseFormat: "weeks" },
    })
    const update = messages.find(
      (message): message is DashboardUpdateCourseMessage =>
        message.command === COMMANDS.DASHBOARD_UPDATE_COURSE
    )
    expect(update?.course.link).toBe(courseLinks[0])
    expect(update?.course.resources.map((r) => r.isNew)).toEqual([false])
  })

  it("downloads only the new and updated files of a course and keeps the other updates", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()

    const messages = await downloadSuccessfully(
      dashboard,
      downloadOfFirstCourse(COMMANDS.DASHBOARD_DOWNLOAD_NEW)
    )

    expect(commandsOf(messages)).toEqual(COMMANDS_OF_A_DOWNLOAD)
    expect(downloadOf(messages)).toMatchObject({
      id: `${COMMANDS.DASHBOARD_DOWNLOAD_NEW}_${courseLinks[0]}`,
      courseLink: courseLinks[0],
      courseName: "Course 1",
      options: { ...defaultExtensionOptions, detectFileUpdates: true },
    })
    expect(downloadOf(messages)?.resources.map((r) => r.href)).toEqual([NEW_FILE, UPDATED_FILE])
    expect(announcedHrefs(courseUpdateOf(messages))).toEqual([REAPPEARED_FILE])
    expect(dashboard.storedCourseData(courseLinks[0])).toMatchObject({
      seenResources: [SEEN_FILE, UPDATED_FILE, REAPPEARED_FILE, NEW_FILE],
      newResources: [],
      reappearedResources: [REAPPEARED_FILE],
      seenActivities: [NEW_ACTIVITY],
      newActivities: [],
      lastModifiedHeaders: { [UPDATED_FILE]: DATE_NOW },
    })
  })

  it("downloads every file of a course and keeps no update", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()

    const messages = await downloadSuccessfully(
      dashboard,
      downloadOfFirstCourse(COMMANDS.DASHBOARD_DOWNLOAD_COURSE)
    )

    expect(commandsOf(messages)).toEqual(COMMANDS_OF_A_DOWNLOAD)
    expect(downloadOf(messages)).toMatchObject({
      id: `${COMMANDS.DASHBOARD_DOWNLOAD_COURSE}_${courseLinks[0]}`,
      courseLink: courseLinks[0],
      courseName: "Course 1",
      options: { ...defaultExtensionOptions, detectFileUpdates: true },
    })
    expect(downloadOf(messages)?.resources.map((r) => r.href)).toEqual(FILES_OF_COURSE)
    expect(announcedHrefs(courseUpdateOf(messages))).toEqual([])
    const storedCourseData = dashboard.storedCourseData(courseLinks[0])
    expect(storedCourseData).toMatchObject({
      seenResources: [SEEN_FILE, UPDATED_FILE, REAPPEARED_FILE, NEW_FILE],
      newResources: [],
      seenActivities: [NEW_ACTIVITY],
      newActivities: [],
      lastModifiedHeaders: { [UPDATED_FILE]: DATE_NOW },
    })
    expect(storedCourseData.reappearedResources).toBeUndefined()
  })

  it("keeps files outstanding until saved and acknowledges activities immediately", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()

    await dashboard.send(downloadOfFirstCourse(COMMANDS.DASHBOARD_DOWNLOAD_NEW))

    expect(dashboard.storedCourseData(courseLinks[0])).toMatchObject({
      newResources: [NEW_FILE],
      seenActivities: [NEW_ACTIVITY],
      lastModifiedHeaders: { [UPDATED_FILE]: DATE_AT_LAST_VISIT },
    })
  })

  it("marks a course as seen without rescanning or sending network requests", async () => {
    const dashboard = await openDashboardWithEveryKindOfUpdate()
    const scanSpy = vi.spyOn(dashboard.CoursePage.prototype, "scan")
    dashboard.fetchMock.mockClear()

    const messages = await dashboard.send(markAsSeenMessage(courseLinks[0]))

    expect(scanSpy).not.toHaveBeenCalled()
    expect(dashboard.fetchMock).not.toHaveBeenCalled()

    const storedCourseData = dashboard.storedCourseData(courseLinks[0])
    expect(storedCourseData).toMatchObject({
      seenResources: [SEEN_FILE, UPDATED_FILE, REAPPEARED_FILE, NEW_FILE],
      newResources: [],
      seenActivities: [NEW_ACTIVITY],
      newActivities: [],
      lastModifiedHeaders: {
        [SEEN_FILE]: DATE_AT_LAST_VISIT,
        [NEW_FILE]: DATE_NOW,
        [UPDATED_FILE]: DATE_NOW,
        [REAPPEARED_FILE]: DATE_AT_LAST_VISIT,
      },
    })
    expect(storedCourseData.reappearedResources).toBeUndefined()
    expect(storedCourseData.reappearedActivities).toBeUndefined()

    expect(dashboard.storedUpdateCounts()).toEqual({
      nUpdates: 0,
      nUpdatesByCourseLink: {
        [courseLinks[0]]: 0,
        [courseLinks[1]]: 0,
      },
    })
    expect(badgeMessagesOf(messages)).toEqual([
      { command: COMMANDS.SET_BADGE, text: "", global: false },
    ])

    const reopenedCourses = scannedCourses(await dashboard.openPopup())
    expect(reopenedCourses).toBeDefined()
    const firstCourse = reopenedCourses!.find((course) => course.link === courseLinks[0])
    expect(firstCourse).toBeDefined()
    expect(firstCourse!.resources.map((resource) => resource.href)).toEqual(FILES_OF_COURSE)
    expect(firstCourse!.activities.map((activity) => activity.href)).toEqual([NEW_ACTIVITY])

    const remainingUpdates = [...firstCourse!.resources, ...firstCourse!.activities].filter(
      (item) => item.isNew || item.isUpdated || item.isReappeared
    )
    expect(remainingUpdates).toEqual([])
  })

  it("preserves other courses updates when marking one course as seen", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      courseData: {
        [courseLinks[0]]: {
          seenResources: [],
          newResources: [],
          seenActivities: [],
          newActivities: [],
        },
        [courseLinks[1]]: {
          seenResources: [],
          newResources: [],
          seenActivities: [],
          newActivities: [],
        },
      },
    })
    const scanSpy = vi.spyOn(dashboard.CoursePage.prototype, "scan")
    dashboard.fetchMock.mockClear()

    const messages = await dashboard.send(markAsSeenMessage(courseLinks[0]))

    expect(scanSpy).not.toHaveBeenCalled()
    expect(dashboard.fetchMock).not.toHaveBeenCalled()
    expect(dashboard.storedUpdateCounts()).toEqual({
      nUpdates: 1,
      nUpdatesByCourseLink: {
        [courseLinks[0]]: 0,
        [courseLinks[1]]: 1,
      },
    })
    expect(badgeMessagesOf(messages)).toEqual([
      { command: COMMANDS.SET_BADGE, text: "1", global: false },
    ])
  })
})

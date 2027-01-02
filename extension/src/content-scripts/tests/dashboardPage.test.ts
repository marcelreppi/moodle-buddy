import { DOMParser, parseHTML } from "linkedom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.unmock("p-limit")

import { COMMANDS } from "@shared/constants"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import {
  CourseData,
  DashboardDownloadCourseMessage,
  DashboardScanResultMessage,
  DashboardUpdateCourseMessage,
  DownloadMessage,
  DownloadFinishedMessage,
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

class FakeMutationObserver {
  static instances: FakeMutationObserver[] = []
  observedTarget: Node | null = null
  disconnected = false

  constructor(private readonly callback: MutationCallback) {
    FakeMutationObserver.instances.push(this)
  }

  observe(target: Node) {
    this.observedTarget = target
  }

  disconnect() {
    this.disconnected = true
  }

  takeRecords(): MutationRecord[] {
    return []
  }

  trigger() {
    if (!this.disconnected) {
      this.callback([], this as unknown as MutationObserver)
    }
  }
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
  initialAdvanceMs?: number
  storageDelayMs?: number
  fetchHandler?: (link: string) => Promise<{
    url: string
    headers: { get: () => string | null }
    text: () => Promise<string>
  }>
}) {
  FakeMutationObserver.instances = []
  const local: Record<string, unknown> = {
    courseData: setup.courseData ?? {},
    options: setup.storedOptions,
  }
  const sent: Message[] = []
  const listeners: ((message: Message) => unknown)[] = []
  const storageDelayMs = setup.storageDelayMs ?? 0

  vi.stubGlobal("chrome", {
    runtime: {
      sendMessage: vi.fn((message: Message) => sent.push(message)),
      onMessage: {
        addListener: (listener: (message: Message) => unknown) => listeners.push(listener),
      },
    },
    storage: {
      local: {
        get: vi.fn(async (key?: string | string[]) => {
          if (storageDelayMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, storageDelayMs))
          }
          if (Array.isArray(key)) {
            return Object.fromEntries(key.map((entry) => [entry, local[entry]]))
          }
          return key ? { [key]: local[key] } : local
        }),
        set: vi.fn(async (items: Record<string, unknown>) => {
          if (storageDelayMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, storageDelayMs))
          }
          Object.assign(local, items)
        }),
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
  vi.stubGlobal("MutationObserver", FakeMutationObserver)
  const fetchMock = vi.fn(async (link: string) => {
    if (setup.fetchHandler) {
      return setup.fetchHandler(link)
    }
    const id = Number(new URL(link).searchParams.get("id"))
    if (setup.failingCourses?.includes(id)) throw new TypeError("Failed to fetch")
    return {
      url: link,
      headers: { get: () => setup.lastModifiedByHref?.[link] ?? null },
      text: async () => setup.coursePages?.[id] ?? coursePage(id),
    }
  })
  vi.stubGlobal("fetch", fetchMock)

  await import("../dashboardPage")
  await vi.advanceTimersByTimeAsync(setup.initialAdvanceMs ?? 0)

  return {
    sent,
    fetchMock,
    storedCourseData(link: string): CourseData {
      return (local.courseData as Record<string, CourseData>)[link]
    },
    storedOverviewCourseLinks(): string[] | undefined {
      return local.overviewCourseLinks as string[] | undefined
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

function scannedCourses(messages: Message[]): { name: string; isNew: boolean }[] | undefined {
  const result = messages.find((message) => message.command === COMMANDS.SCAN_RESULT)
  return (result as { courses?: { name: string; isNew: boolean }[] } | undefined)?.courses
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

  it("starts scanning immediately without waiting two seconds when course links are already rendered", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      initialAdvanceMs: 0,
    })

    expect(dashboard.fetchMock).toHaveBeenCalledTimes(2)
    expect(FakeMutationObserver.instances).toHaveLength(0)
    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(["Course 1", "Course 2"])
  })

  it("picks up dynamically added course links via DOM mutation before the timeout", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      mainContent: '<div data-region="courses-view" data-grouping="all"></div>',
      initialAdvanceMs: 100,
    })

    expect(dashboard.fetchMock).not.toHaveBeenCalled()
    expect(FakeMutationObserver.instances).toHaveLength(1)
    expect(FakeMutationObserver.instances[0].disconnected).toBe(false)

    const regionMain = document.querySelector("#region-main")!
    regionMain.innerHTML = linksOfTwoCourses
    FakeMutationObserver.instances[0].trigger()
    await vi.advanceTimersByTimeAsync(0)

    expect(FakeMutationObserver.instances[0].disconnected).toBe(true)
    expect(dashboard.fetchMock).toHaveBeenCalledTimes(2)
    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(["Course 1", "Course 2"])
  })

  it("waits for the course overview loading placeholder to disappear before scanning", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      mainContent: `
        <div data-region="recentlyaccessedcourses-view">
          <a href="${courseLink(1)}">Course 1</a>
        </div>
        <div data-region="courses-view" data-grouping="all">
          <div data-region="course-view-content">
            <div data-region="loading-placeholder-content"></div>
          </div>
        </div>`,
      initialAdvanceMs: 100,
    })

    expect(dashboard.fetchMock).not.toHaveBeenCalled()
    expect(FakeMutationObserver.instances).toHaveLength(1)

    const courseViewContent = document.querySelector("[data-region='course-view-content']")!
    courseViewContent.innerHTML = `<a href="${courseLink(2)}">Course 2</a>`
    FakeMutationObserver.instances[0].trigger()
    await vi.advanceTimersByTimeAsync(0)

    expect(FakeMutationObserver.instances[0].disconnected).toBe(true)
    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(["Course 1", "Course 2"])
  })

  it("resolves cleanly after the timeout on an empty dashboard", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      mainContent: '<div data-region="courses-view" data-grouping="all"></div>',
      initialAdvanceMs: 5999,
    })

    expect(scannedCourseNames(await dashboard.openPopup())).toBeUndefined()
    expect(FakeMutationObserver.instances).toHaveLength(1)
    expect(FakeMutationObserver.instances[0].disconnected).toBe(false)

    await vi.advanceTimersByTimeAsync(1)

    const messages = await dashboard.openPopup()
    expect(FakeMutationObserver.instances[0].disconnected).toBe(true)
    expect(messages.map((message) => message.command)).not.toContain(COMMANDS.ERROR_VIEW)
    expect(scannedCourseNames(messages)).toEqual([])
  })

  it("scans courses with bounded concurrency, preserves order, and persists all courseData entries", async () => {
    const courseIds = [1, 2, 3, 4, 5, 6, 7, 8]
    const allCourseLinks = courseIds.map(courseLink)
    let inFlight = 0
    let maxInFlight = 0

    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      mainContent: `
        <div data-region="courses-view" data-grouping="all"></div>
        ${allCourseLinks.map((link) => `<a href="${link}">Course</a>`).join("")}`,
      initialAdvanceMs: 0,
      storageDelayMs: 5,
      fetchHandler: async (link) => {
        const id = Number(new URL(link).searchParams.get("id"))
        inFlight++
        maxInFlight = Math.max(maxInFlight, inFlight)
        const responseDelayMs = (courseIds.length + 1 - id) * 10
        await new Promise((resolve) => setTimeout(resolve, responseDelayMs))
        inFlight--
        return {
          url: link,
          headers: { get: () => null },
          text: async () => coursePage(id),
        }
      },
    })

    await vi.advanceTimersByTimeAsync(1000)

    expect(maxInFlight).toBe(4)
    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(
      courseIds.map((id) => `Course ${id}`)
    )
    expect(dashboard.storedOverviewCourseLinks()).toEqual(allCourseLinks)
    for (const id of courseIds) {
      expect(dashboard.storedCourseData(courseLink(id))).toMatchObject({
        seenResources: [`${origin}/mod/resource/view.php?id=${id}`],
      })
    }
  })

  it("rescans when additional course links appear after the initial scan", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      mainContent: `
        <div data-region="courses-view" data-grouping="all"></div>
        <a href="${courseLink(1)}">Course 1</a>`,
      initialAdvanceMs: 0,
    })

    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(["Course 1"])

    const regionMain = document.querySelector("#region-main")!
    regionMain.innerHTML = linksOfTwoCourses

    const messagesOnReopen = await dashboard.openPopup()
    await vi.advanceTimersByTimeAsync(0)

    expect(scannedCourseNames(messagesOnReopen)).toBeUndefined()
    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(["Course 1", "Course 2"])
  })

  it("decrements scanTotal and publishes progress when a course redirects", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      initialAdvanceMs: 0,
      fetchHandler: async (link) => {
        const id = Number(new URL(link).searchParams.get("id"))
        if (id === 2) {
          return {
            url: `${origin}/login/index.php`,
            headers: { get: () => null },
            text: async () => "<html></html>",
          }
        }
        return {
          url: link,
          headers: { get: () => null },
          text: async () => coursePage(id),
        }
      },
    })

    const progressUpdates = dashboard.sent.filter(
      (message) => message.command === COMMANDS.SCAN_IN_PROGRESS
    )
    expect(progressUpdates[progressUpdates.length - 1]).toMatchObject({
      command: COMMANDS.SCAN_IN_PROGRESS,
      completed: 1,
      total: 1,
    })
    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(["Course 1"])
  })

  it("still finishes the scan and sends results if saving overviewCourseLinks fails", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      initialAdvanceMs: 0,
    })

    const storageSet = vi.mocked(chrome.storage.local.set)
    const originalImpl = storageSet.getMockImplementation()
    storageSet.mockImplementation((async (items: Record<string, unknown>) => {
      if ("overviewCourseLinks" in items) {
        throw new Error("Quota exceeded")
      }
      return (originalImpl as ((value: Record<string, unknown>) => Promise<void>) | undefined)?.(
        items
      )
    }) as typeof chrome.storage.local.set)

    const coursesView = document.querySelector<HTMLElement>("[data-region='courses-view']")!
    coursesView.dataset.grouping = "inprogress"

    await dashboard.openPopup()
    await vi.advanceTimersByTimeAsync(0)

    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(["Course 1", "Course 2"])
  })

  it("recovers from a failed initial scan when new course links appear", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      failingCourses: [1],
      mainContent: `
        <div data-region="courses-view" data-grouping="all"></div>
        <a href="${courseLink(1)}">Course 1</a>`,
      initialAdvanceMs: 0,
    })

    expect(commandsOf(await dashboard.openPopup())).toEqual([COMMANDS.ERROR_VIEW])

    const regionMain = document.querySelector("#region-main")!
    regionMain.innerHTML = linksOfTwoCourses

    await dashboard.openPopup()
    await vi.advanceTimersByTimeAsync(0)

    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(["Course 2"])
  })

  it("rescans before publishing when additional course links render during an in-flight scan", async () => {
    let releaseFirstFetch!: () => void
    const firstFetchPending = new Promise<void>((resolve) => {
      releaseFirstFetch = resolve
    })
    let isFirstCall = true

    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      mainContent: `
        <div data-region="courses-view" data-grouping="all"></div>
        <a href="${courseLink(1)}">Course 1</a>`,
      initialAdvanceMs: 0,
      fetchHandler: async (link) => {
        const id = Number(new URL(link).searchParams.get("id"))
        if (id === 1 && isFirstCall) {
          isFirstCall = false
          await firstFetchPending
        }
        return {
          url: link,
          headers: { get: () => null },
          text: async () => coursePage(id),
        }
      },
    })

    const regionMain = document.querySelector("#region-main")!
    regionMain.innerHTML = linksOfTwoCourses

    const whileScanning = await dashboard.openPopup()
    expect(commandsOf(whileScanning)).toEqual([COMMANDS.SCAN_IN_PROGRESS])

    releaseFirstFetch()
    await vi.advanceTimersByTimeAsync(0)

    const finalCourses = scannedCourses(await dashboard.openPopup())
    expect(finalCourses?.map((course) => course.name)).toEqual(["Course 1", "Course 2"])
    expect(finalCourses?.map((course) => course.isNew)).toEqual([true, true])
    expect(dashboard.fetchMock).toHaveBeenCalledTimes(2)
    expect(dashboard.storedOverviewCourseLinks()).toEqual(courseLinks)
  })

  it("does not retry a permanently stuck loading placeholder after the initial timeout", async () => {
    const dashboard = await openDashboard({
      storedOptions: defaultExtensionOptions,
      mainContent: `
        <div data-region="recentlyaccessedcourses-view">
          <a href="${courseLink(1)}">Course 1</a>
        </div>
        <div data-region="courses-view" data-grouping="all">
          <div data-region="loading-placeholder-content"></div>
        </div>`,
      initialAdvanceMs: 6000,
    })

    expect(scannedCourseNames(await dashboard.openPopup())).toEqual(["Course 1"])
    expect(dashboard.fetchMock).toHaveBeenCalledTimes(1)
  })
})

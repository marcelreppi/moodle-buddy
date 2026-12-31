import { DOMParser, parseHTML } from "linkedom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { DashboardScanResultMessage, DashboardUpdateCourseMessage, Message } from "types"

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
  vi.stubGlobal(
    "fetch",
    vi.fn(async (link: string) => {
      const id = Number(new URL(link).searchParams.get("id"))
      if (setup.failingCourses?.includes(id)) throw new TypeError("Failed to fetch")
      return { url: link, text: async () => coursePage(id) }
    })
  )

  await import("../dashboardPage")
  // The scan waits two seconds for the dashboard to finish loading
  await vi.advanceTimersByTimeAsync(3000)

  return {
    sent,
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

function scannedCourseNames(messages: Message[]): string[] | undefined {
  const result = messages.find((message) => message.command === COMMANDS.SCAN_RESULT)
  return (result as { courses?: { name: string }[] } | undefined)?.courses?.map((c) => c.name)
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

    const messages = await dashboard.send({
      command: COMMANDS.DASHBOARD_DOWNLOAD_COURSE,
      link: courseLinks[0],
    } as Message)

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
})

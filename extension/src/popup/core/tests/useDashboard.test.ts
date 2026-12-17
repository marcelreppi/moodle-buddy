import { beforeEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import { DOWNLOAD_FAILURE } from "@shared/downloadFailure"
import { DashboardCourseData, DownloadProgressMessage, Message } from "@types"
import { activeTab } from "../../state"
import { useDashboard } from "../useDashboard"
import { buildResource, stubBrowser } from "./testHelpers"

vi.mock("@shared/helpers", () => ({ sendEvent: vi.fn() }))

const DESIGN = "test"

function buildCourse(name: string, fileCount: number, newCount: number): DashboardCourseData {
  const resources = Array.from({ length: fileCount }, (_, index) =>
    buildResource({ name: `${name} file ${index}`, isNew: index < newCount })
  )
  return {
    name,
    link: `https://moodle.test/course/${name}`,
    isNew: false,
    resources,
    activities: [],
  }
}

function buildProgress(
  course: DashboardCourseData,
  changes: Partial<DownloadProgressMessage>
): DownloadProgressMessage {
  return {
    command: COMMANDS.DOWNLOAD_PROGRESS,
    id: course.link,
    courseLink: course.link,
    courseName: course.name,
    completed: 0,
    total: 1,
    errors: 0,
    isDone: false,
    ...changes,
  }
}

function scan(browser: ReturnType<typeof stubBrowser>, courses: DashboardCourseData[]) {
  browser.receive({ command: COMMANDS.SCAN_RESULT, courses } as Message)
}

async function settle() {
  await new Promise((resolve) => setTimeout(resolve))
}

describe("useDashboard", () => {
  let browser: ReturnType<typeof stubBrowser>

  beforeEach(() => {
    browser = stubBrowser()
    activeTab.value = { id: 1 } as chrome.tabs.Tab
  })

  it("asks the page for its courses and shows the ones with updates first", () => {
    const dashboard = useDashboard(DESIGN)
    expect(dashboard.isScanning.value).toBe(true)

    scan(browser, [buildCourse("quiet", 3, 0), buildCourse("busy", 3, 2)])

    expect(browser.getCommandsSentToTab()).toEqual([COMMANDS.INIT_SCAN])
    expect(dashboard.courses.value.map((course) => course.name)).toEqual(["busy", "quiet"])
    expect(dashboard.newResourceCount.value).toBe(2)
    expect(dashboard.coursesWithUpdates.value).toHaveLength(1)
  })

  it("keeps the result of a download with its failures", () => {
    const dashboard = useDashboard(DESIGN)
    const course = buildCourse("busy", 3, 2)
    scan(browser, [course])

    dashboard.downloadNew(dashboard.courses.value[0])
    expect(dashboard.courses.value[0].download?.isPending).toBe(true)

    const failure = { name: "Slides", reason: DOWNLOAD_FAILURE.NOT_FOUND }
    browser.receive(buildProgress(course, { completed: 1, total: 1, errors: 1, failure }))
    browser.receive(
      buildProgress(course, {
        completed: 1,
        total: 1,
        errors: 1,
        isDone: true,
        loginRequired: true,
      })
    )

    const [shownCourse] = dashboard.courses.value
    expect(shownCourse.download).toBeUndefined()
    expect(shownCourse.result).toMatchObject({
      completed: 1,
      failed: 1,
      failures: [failure],
      loginRequired: true,
    })
    expect(dashboard.isDownloading.value).toBe(false)
  })

  it("downloads the new files of all courses one after the other", async () => {
    const dashboard = useDashboard(DESIGN)
    const first = buildCourse("first", 3, 1)
    const second = buildCourse("second", 3, 2)
    scan(browser, [first, buildCourse("quiet", 3, 0), second])

    dashboard.downloadAllNew()
    await settle()

    const downloadsStarted = () =>
      browser.sentToTab.filter((m) => m.command === COMMANDS.DASHBOARD_DOWNLOAD_NEW)
    expect(downloadsStarted()).toHaveLength(1)
    expect(dashboard.isQueueRunning.value).toBe(true)

    browser.receive(buildProgress(second, { completed: 2, total: 2, isDone: true }))
    await settle()
    expect(downloadsStarted()).toHaveLength(2)

    browser.receive(buildProgress(first, { completed: 1, total: 1, isDone: true }))
    await settle()
    expect(downloadsStarted()).toHaveLength(2)
    expect(dashboard.isQueueRunning.value).toBe(false)
  })

  it("leaves courses without files out of a download of everything", async () => {
    const dashboard = useDashboard(DESIGN)
    scan(browser, [buildCourse("empty", 0, 0)])

    await dashboard.downloadAll()

    expect(browser.getCommandsSentToTab()).toEqual([COMMANDS.INIT_SCAN])
    expect(dashboard.isQueueRunning.value).toBe(false)
  })

  it("forgets the updates of a course that is marked as seen", () => {
    const dashboard = useDashboard(DESIGN)
    scan(browser, [buildCourse("busy", 3, 2)])

    dashboard.markAsSeen(dashboard.courses.value[0])

    expect(dashboard.courses.value[0].hasUpdates).toBe(false)
    expect(browser.getCommandsSentToTab()).toContain(COMMANDS.MARK_AS_SEEN)
  })

  it("replaces a course that the page scanned again", () => {
    const dashboard = useDashboard(DESIGN)
    const course = buildCourse("busy", 3, 2)
    scan(browser, [course])

    const rescanned = {
      ...course,
      resources: course.resources.map((r) => ({ ...r, isNew: false })),
    }
    browser.receive({ command: COMMANDS.DASHBOARD_UPDATE_COURSE, course: rescanned } as Message)

    expect(dashboard.courses.value[0].hasUpdates).toBe(false)
  })
})

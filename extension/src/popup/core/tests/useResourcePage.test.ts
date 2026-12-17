import { beforeEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { CourseCrawlMessage, DownloadProgressMessage, Message, Resource } from "@types"
import { activeTab, options } from "../../state"
import { DOWNLOAD_PHASE, RESOURCE_PAGE_KIND, useResourcePage } from "../useResourcePage"
import { buildResource, stubBrowser } from "./testHelpers"

const sendEvent = vi.hoisted(() => vi.fn())
vi.mock("@shared/helpers", () => ({ sendEvent }))

const DESIGN = "test"

function buildResources(): Resource[] {
  return [
    buildResource({ name: "Old slides" }),
    buildResource({ name: "New slides", isNew: true }),
    buildResource({ name: "Changed sheet", isUpdated: true }),
  ]
}

function buildProgress(changes: Partial<DownloadProgressMessage>): DownloadProgressMessage {
  return {
    command: COMMANDS.DOWNLOAD_PROGRESS,
    id: "download",
    courseLink: "https://moodle.test/course/1",
    courseName: "Course",
    completed: 0,
    total: 3,
    errors: 0,
    isDone: false,
    ...changes,
  }
}

describe("useResourcePage", () => {
  let browser: ReturnType<typeof stubBrowser>

  function openCoursePage(resources = buildResources()) {
    const page = useResourcePage(RESOURCE_PAGE_KIND.COURSE, DESIGN)
    browser.receive({
      command: COMMANDS.SCAN_RESULT,
      resources,
      activities: [],
      courseName: "Course",
    } as Message)
    return page
  }

  beforeEach(() => {
    browser = stubBrowser()
    activeTab.value = { id: 1, title: "Tab title" } as chrome.tabs.Tab
    options.value = { ...defaultExtensionOptions }
  })

  it("selects everything after the scan", () => {
    const page = openCoursePage()

    expect(page.isScanning.value).toBe(false)
    expect(page.courseName.value).toBe("Course")
    expect(page.selection.counts.value.selected).toBe(3)
    expect(page.canDownload.value).toBe(true)
  })

  it("selects only what is new when the student prefers that", () => {
    options.value = { ...defaultExtensionOptions, onlyNewResources: true }

    const page = openCoursePage()

    expect(page.selection.selected.value.map((r) => r.name)).toEqual([
      "New slides",
      "Changed sheet",
    ])
  })

  it("reads the videos of a video page", () => {
    const page = useResourcePage(RESOURCE_PAGE_KIND.VIDEOSERVICE, DESIGN)
    const video = buildResource({ name: "Lecture", type: "videoservice" })

    browser.receive({ command: COMMANDS.SCAN_RESULT, videoResources: [video] } as Message)

    expect(page.selection.counts.value.all).toBe(1)
    expect(page.courseName.value).toBe("Tab title")
  })

  it("sends the selected files with the file name options to the page", () => {
    const page = openCoursePage()
    page.selection.selectNewOrUpdated()
    page.fileNameOptions.prependFileIndexToFileName = true

    page.startDownload()

    const crawl = browser.sentToTab.find(
      (message) => message.command === COMMANDS.COURSE_CRAWL
    ) as CourseCrawlMessage
    expect(crawl.selectedResources.map((r) => r.name)).toEqual(["New slides", "Changed sheet"])
    expect(crawl.options).toMatchObject({
      useMoodleFileName: true,
      prependFileIndexToFileName: true,
      prependCourseNameToFileName: false,
    })
    expect(page.phase.value).toBe(DOWNLOAD_PHASE.RUNNING)
    expect(sendEvent).toHaveBeenCalledWith(
      "download-course-page-simple-only-new",
      true,
      expect.objectContaining({ numberOfFiles: 2 })
    )
  })

  it("names the event of a hand-picked download like the old detailed tab", () => {
    const page = openCoursePage()
    page.selection.toggle(page.selection.downloadable.value[1])

    page.startDownload()

    expect(sendEvent).toHaveBeenCalledWith("download-course-page-detailed", true, expect.anything())
  })

  it("keeps the result and forgets that the downloaded files were new", () => {
    const page = openCoursePage()
    page.startDownload()

    browser.receive(buildProgress({ completed: 3, total: 3, isDone: true }))

    expect(page.phase.value).toBe(DOWNLOAD_PHASE.FINISHED)
    expect(page.result.value).toMatchObject({ completed: 3, failed: 0, wasCancelled: false })
    expect(page.hasUpdates.value).toBe(false)

    page.dismissResult()
    expect(page.phase.value).toBe(DOWNLOAD_PHASE.IDLE)
  })

  it("ignores progress that still arrives after a cancelled download", () => {
    const page = openCoursePage()
    page.startDownload()
    browser.receive(buildProgress({ completed: 1 }))

    page.cancelDownload()
    browser.receive(buildProgress({ completed: 2 }))

    expect(browser.sentToRuntime.map((m) => m.command)).toContain(COMMANDS.CANCEL_DOWNLOAD)
    expect(page.result.value).toMatchObject({ completed: 1, wasCancelled: true })
  })

  it("does not start a download without a selection", () => {
    const page = openCoursePage()
    page.selection.selectNone()

    page.startDownload()

    expect(page.phase.value).toBe(DOWNLOAD_PHASE.IDLE)
    expect(browser.getCommandsSentToTab()).not.toContain(COMMANDS.COURSE_CRAWL)
  })

  it("marks everything as seen", () => {
    const page = openCoursePage()

    page.markAsSeen()

    expect(page.hasUpdates.value).toBe(false)
    expect(browser.getCommandsSentToTab()).toContain(COMMANDS.MARK_AS_SEEN)
  })
})

import { parseHTML } from "linkedom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { CourseData, DownloadMessage, Message, PageScanResultMessage } from "types"
import { type FakeBrowser, createFakeBrowser } from "../../../test/fakeBrowser"

const ORIGIN = "https://moodle.example.edu"
const COURSE_LINK = `${ORIGIN}/course/view.php?id=1`
const NEW_FILE = `${ORIGIN}/mod/resource/view.php?id=12`
const SAVED_FILE = `${ORIGIN}/pluginfile.php/12/mod_resource/content/1/notes.pdf`
const NEW_FORUM = `${ORIGIN}/mod/forum/view.php?id=15`
const DATE_OF_FILE = "Mon, 01 Jun 2026 08:00:00 GMT"
const DATE_OF_CHANGED_FILE = "Tue, 02 Jun 2026 08:00:00 GMT"
const TIME_FOR_PENDING_WORK_MS = 1000

const COURSE_PAGE = `
  <html><body class="format-weeks">
    <div class="page-header-headings"><h1>Course 1</h1></div>
    <main id="region-main">
      <li id="module-12" class="activity resource">
        <a href="${NEW_FILE}"><span class="instancename">Notes</span></a>
      </li>
      <li id="module-15" class="activity forum">
        <a href="${NEW_FORUM}"><span class="instancename">Forum</span></a>
      </li>
    </main>
  </body></html>`

const NOTHING_SEEN: CourseData = {
  seenResources: [],
  newResources: [],
  seenActivities: [],
  newActivities: [],
  lastModifiedHeaders: {},
}

const SEEN_ON_MONDAY: CourseData = {
  ...NOTHING_SEEN,
  seenResources: [NEW_FILE],
  seenActivities: [NEW_FORUM],
  lastModifiedHeaders: { [NEW_FILE]: DATE_OF_FILE },
}

let browser: FakeBrowser
/** Requests for the date of a file wait for this, like on a slow connection. */
let dateRequestsMayBeAnswered: Promise<void>
let dateOfFile: string
/** Some sites tell the date of a file only with the file itself. */
let isDateOnlySentWithFile: boolean

async function answerLikeMoodle(link: string, init?: RequestInit) {
  const isDateRequest = init?.method === "HEAD"
  if (isDateRequest) {
    await dateRequestsMayBeAnswered
  }
  const headers = new Headers({ "content-type": "application/pdf" })
  if (!isDateRequest || !isDateOnlySentWithFile) {
    headers.set("last-modified", dateOfFile)
  }
  return {
    url: link === NEW_FILE ? SAVED_FILE : link,
    ok: true,
    status: 200,
    headers,
    body: { cancel: async () => undefined },
    text: async () => "",
  }
}

function letPendingWorkHappen() {
  return vi.advanceTimersByTimeAsync(TIME_FOR_PENDING_WORK_MS)
}

/**
 * Loads the content script of a course page next to the background script. The course has a
 * file and a forum that are new, unless nothing is stored for it yet.
 */
async function openCoursePage({
  isFirstVisit = false,
  isFirstConnectionCut = false,
  stored = NOTHING_SEEN,
} = {}) {
  browser = createFakeBrowser({
    options: { ...defaultExtensionOptions, detectFileUpdates: true },
    courseData: isFirstVisit ? {} : { [COURSE_LINK]: stored },
  })
  if (isFirstConnectionCut) {
    browser.cutNextConnection()
  }
  dateRequestsMayBeAnswered = Promise.resolve()
  dateOfFile = DATE_OF_FILE
  vi.stubGlobal("chrome", browser.chrome)
  vi.stubGlobal("document", parseHTML(COURSE_PAGE).document)
  vi.stubGlobal("location", { href: COURSE_LINK })
  vi.stubGlobal("fetch", vi.fn(answerLikeMoodle))

  await import("../../background-scripts/downloader")
  await import("../coursePage")
  await letPendingWorkHappen()
}

function sentWith<M extends Message>(command: string): M[] {
  return browser.sent.filter((message) => message.command === command)
}

function storedCourse(): CourseData {
  return browser.storage().courseData[COURSE_LINK]
}

describe("the page of a course", () => {
  beforeEach(() => {
    isDateOnlySentWithFile = false
    vi.resetModules()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("marks a file as seen that is downloaded while the page is being scanned again", async () => {
    await openCoursePage()
    const [scanResult] = sentWith<PageScanResultMessage>(COMMANDS.SCAN_RESULT)
    expect(scanResult.resources.map((r) => r.isNew)).toEqual([true])
    let answerDateRequests!: () => void
    dateRequestsMayBeAnswered = new Promise((resolve) => {
      answerDateRequests = resolve
    })

    // The popup marks the activities it shows as seen, which scans the page again
    void browser.sendFromPopup({ command: COMMANDS.UPDATE_ACTIVITIES })
    await letPendingWorkHappen()
    void browser.sendFromPopup({
      command: COMMANDS.COURSE_CRAWL,
      selectedResources: scanResult.resources,
      options: defaultExtensionOptions,
    })
    await letPendingWorkHappen()
    await browser.completeDownload(1)
    answerDateRequests()
    await letPendingWorkHappen()

    const [download] = sentWith<DownloadMessage>(COMMANDS.DOWNLOAD)
    expect(download.seenAfterDownload?.items.resources.map((r) => r.href)).toEqual([NEW_FILE])
    expect(browser.downloads.map(({ url }) => url)).toEqual([SAVED_FILE])
    expect(storedCourse()).toMatchObject({ seenResources: [NEW_FILE], newResources: [] })
  })

  it.each([{ isDateOnlySentWithFile: false }, { isDateOnlySentWithFile: true }])(
    "forgets an update that a failed download found once it is marked as seen, date only with the file: $isDateOnlySentWithFile",
    async (site) => {
      isDateOnlySentWithFile = site.isDateOnlySentWithFile
      await openCoursePage({ stored: SEEN_ON_MONDAY })
      const [scanResult] = sentWith<PageScanResultMessage>(COMMANDS.SCAN_RESULT)
      expect(scanResult.resources.map((r) => r.isUpdated)).toEqual([false])
      dateOfFile = DATE_OF_CHANGED_FILE
      void browser.sendFromPopup({
        command: COMMANDS.COURSE_CRAWL,
        selectedResources: scanResult.resources,
        options: defaultExtensionOptions,
      })
      await letPendingWorkHappen()
      await browser.interruptDownload(1)
      await letPendingWorkHappen()
      expect(storedCourse().unseenRevisions).toEqual({ [NEW_FILE]: DATE_OF_CHANGED_FILE })

      void browser.sendFromPopup({ command: COMMANDS.MARK_AS_SEEN })
      await letPendingWorkHappen()

      expect(storedCourse().unseenRevisions).toEqual({})
      expect(storedCourse().lastModifiedHeaders).toEqual({ [NEW_FILE]: DATE_OF_CHANGED_FILE })
      const resultsBefore = sentWith(COMMANDS.SCAN_RESULT).length
      void browser.sendFromPopup({ command: COMMANDS.INIT_SCAN })
      await letPendingWorkHappen()
      const scanResults = sentWith<PageScanResultMessage>(COMMANDS.SCAN_RESULT)
      expect(scanResults).toHaveLength(resultsBefore + 1)
      const afterMarking = scanResults[scanResults.length - 1]
      expect(afterMarking.resources.map((r) => r.isUpdated)).toEqual([false])
    }
  )

  it("scans again for the next popup when the connection of the first scan was cut", async () => {
    await openCoursePage({ isFirstVisit: true, isFirstConnectionCut: true })
    expect(sentWith(COMMANDS.SCAN_RESULT)).toEqual([])

    void browser.sendFromPopup({ command: COMMANDS.INIT_SCAN })
    await letPendingWorkHappen()

    const [scanResult] = sentWith<PageScanResultMessage>(COMMANDS.SCAN_RESULT)
    expect(scanResult.resources.map((r) => r.href)).toEqual([NEW_FILE])
    expect(storedCourse().seenResources).toEqual([NEW_FILE])
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import { createDownloadEndTracker, isDashboardDownload } from "../downloadEnd"

const COURSE = "https://moodle.example/course/view.php?id=1"
const OTHER_COURSE = "https://moodle.example/course/view.php?id=2"
const END_DISPLAY_MS = 2000
const LONGEST_WAIT_MS = 6000
const UPDATED = true
const NOT_UPDATED = false

describe("the end of a download on a course card", () => {
  const onOver = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    onOver.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("is not reached by the display time alone", () => {
    createDownloadEndTracker(onOver).downloadHasEnded(COURSE)

    vi.advanceTimersByTime(END_DISPLAY_MS)

    expect(onOver).not.toHaveBeenCalled()
  })

  it("is not reached before the end was shown for a moment", () => {
    const downloadEnd = createDownloadEndTracker(onOver)
    downloadEnd.downloadHasEnded(COURSE)
    downloadEnd.courseWasUpdated(COURSE)

    vi.advanceTimersByTime(END_DISPLAY_MS - 1)

    expect(onOver).not.toHaveBeenCalled()
  })

  it("is reached when the updated course arrives after the display time", () => {
    const downloadEnd = createDownloadEndTracker(onOver)
    downloadEnd.downloadHasEnded(COURSE)
    vi.advanceTimersByTime(END_DISPLAY_MS)

    downloadEnd.courseWasUpdated(COURSE)

    expect(onOver).toHaveBeenCalledExactlyOnceWith(COURSE, UPDATED)
  })

  it("is reached when the display time ends after the updated course arrived", () => {
    const downloadEnd = createDownloadEndTracker(onOver)
    downloadEnd.downloadHasEnded(COURSE)
    downloadEnd.courseWasUpdated(COURSE)

    vi.advanceTimersByTime(END_DISPLAY_MS)

    expect(onOver).toHaveBeenCalledExactlyOnceWith(COURSE, UPDATED)
  })

  it("is reached without the updated course when the page does not send it in time", () => {
    createDownloadEndTracker(onOver).downloadHasEnded(COURSE)

    vi.advanceTimersByTime(LONGEST_WAIT_MS)

    expect(onOver).toHaveBeenCalledExactlyOnceWith(COURSE, NOT_UPDATED)
  })

  it("is reached after the usual moment when the course was updated before the popup heard of it", () => {
    const downloadEnd = createDownloadEndTracker(onOver)
    downloadEnd.courseWasUpdated(COURSE)
    downloadEnd.downloadHasEnded(COURSE)

    vi.advanceTimersByTime(END_DISPLAY_MS)

    expect(onOver).toHaveBeenCalledExactlyOnceWith(COURSE, UPDATED)
  })

  it("does not take the update of an earlier download for that of the next one", () => {
    const downloadEnd = createDownloadEndTracker(onOver)
    downloadEnd.courseWasUpdated(COURSE)
    downloadEnd.forget(COURSE)
    downloadEnd.downloadHasEnded(COURSE)

    vi.advanceTimersByTime(END_DISPLAY_MS)

    expect(onOver).not.toHaveBeenCalled()
  })

  it("is counted per course", () => {
    const downloadEnd = createDownloadEndTracker(onOver)
    downloadEnd.downloadHasEnded(COURSE)
    downloadEnd.courseWasUpdated(OTHER_COURSE)

    vi.advanceTimersByTime(END_DISPLAY_MS)

    expect(onOver).not.toHaveBeenCalled()
  })

  it("is not reached for a download that the next one of the course has replaced", () => {
    const downloadEnd = createDownloadEndTracker(onOver)
    downloadEnd.downloadHasEnded(COURSE)
    vi.advanceTimersByTime(LONGEST_WAIT_MS - 1)

    downloadEnd.forget(COURSE)
    vi.advanceTimersByTime(LONGEST_WAIT_MS)

    expect(onOver).not.toHaveBeenCalled()
  })

  it("is not reached for any earlier download when all courses are downloaded again", () => {
    const downloadEnd = createDownloadEndTracker(onOver)
    downloadEnd.downloadHasEnded(COURSE)
    downloadEnd.downloadHasEnded(OTHER_COURSE)

    downloadEnd.forgetAll()
    vi.advanceTimersByTime(LONGEST_WAIT_MS)

    expect(onOver).not.toHaveBeenCalled()
  })
})

describe("a download that a popup of the dashboard hears of", () => {
  it.each([COMMANDS.DASHBOARD_DOWNLOAD_COURSE, COMMANDS.DASHBOARD_DOWNLOAD_NEW])(
    "is one of the dashboard when it was started with %s",
    (command) => {
      expect(isDashboardDownload(`${command}_${COURSE}`, COURSE)).toBe(true)
    }
  )

  it("is not one of the dashboard when it was started on the page of the course", () => {
    expect(isDashboardDownload(`${COMMANDS.COURSE_CRAWL}_${COURSE}`, COURSE)).toBe(false)
  })
})

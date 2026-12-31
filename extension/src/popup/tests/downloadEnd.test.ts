import { describe, expect, it } from "vitest"

import { createDownloadEndTracker } from "../downloadEnd"

const COURSE = "https://moodle.example/course/view.php?id=1"
const OTHER_COURSE = "https://moodle.example/course/view.php?id=2"

describe("the end of a download on a course card", () => {
  it("is not reached by the display time alone", () => {
    const downloadEnd = createDownloadEndTracker()

    expect(downloadEnd.endWasShown(COURSE)).toBe(false)
  })

  it("is not reached by the updated course alone", () => {
    const downloadEnd = createDownloadEndTracker()

    expect(downloadEnd.courseWasUpdated(COURSE)).toBe(false)
  })

  it("is reached when the updated course arrives after the display time", () => {
    const downloadEnd = createDownloadEndTracker()
    downloadEnd.endWasShown(COURSE)

    expect(downloadEnd.courseWasUpdated(COURSE)).toBe(true)
  })

  it("is reached when the display time ends after the updated course arrived", () => {
    const downloadEnd = createDownloadEndTracker()
    downloadEnd.courseWasUpdated(COURSE)

    expect(downloadEnd.endWasShown(COURSE)).toBe(true)
  })

  it("is counted per course", () => {
    const downloadEnd = createDownloadEndTracker()
    downloadEnd.courseWasUpdated(OTHER_COURSE)

    expect(downloadEnd.endWasShown(COURSE)).toBe(false)
  })

  it("starts over with the next download of the course", () => {
    const downloadEnd = createDownloadEndTracker()
    downloadEnd.courseWasUpdated(COURSE)
    downloadEnd.forget(COURSE)

    expect(downloadEnd.endWasShown(COURSE)).toBe(false)
  })

  it("starts over for every course when all are downloaded again", () => {
    const downloadEnd = createDownloadEndTracker()
    downloadEnd.courseWasUpdated(COURSE)
    downloadEnd.forgetAll()

    expect(downloadEnd.endWasShown(COURSE)).toBe(false)
  })
})

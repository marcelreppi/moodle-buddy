import { parseHTML } from "linkedom"
import { describe, expect, it } from "vitest"

import CoursePage from "@/models/CoursePage"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { createMemoryPageStorage } from "@/tracking/tests/memoryPageStorage"
import {
  COURSE_LINK,
  downloadedFileNames,
  fileResource,
  htmlPage,
  mockFetch,
  pluginFile,
  startDownload,
  waitForDownloads,
} from "./support"

describe("Last-Modified in downloaded file names", () => {
  const options = {
    ...defaultExtensionOptions,
    detectFileUpdates: true,
    prependLastModifiedToFileName: true,
  }
  const { href } = fileResource()
  const fileURL = pluginFile().href
  const original = new Date("2026-03-03T09:05:07").toUTCString()
  const updated = new Date("2026-03-04T10:06:08").toUTCString()
  const originalPath = "Physics/2026-03-03_09-05-07_Lecture.pdf"
  const updatedPath = "Physics/2026-03-04_10-06-08_Lecture.pdf"

  function createCourse() {
    const { document } = parseHTML(
      htmlPage(`
      <li id="module-1" class="activity resource">
        <a href="${href}"><span class="instancename">Lecture</span></a>
      </li>`)
    )
    return new CoursePage(COURSE_LINK, document as unknown as Document, options)
  }

  it.each([
    ["on the first scan", original, original, originalPath],
    ["when only the scan supplies a date", original, undefined, originalPath],
    ["when only the file response supplies a date", undefined, original, originalPath],
    ["when the file changes after the scan", original, updated, updatedPath],
    ["when the server returns an invalid date", "unknown", "unknown", "Physics/Lecture.pdf"],
    ["when only the lookup date is valid", original, "unknown", originalPath],
    ["when no date is available", undefined, undefined, "Physics/Lecture.pdf"],
  ])("%s", async (_, scanDate, fileDate, expectedPath) => {
    const page = createCourse()
    const storage = createMemoryPageStorage({ options })
    mockFetch({ [href]: { url: fileURL, lastModified: scanDate } })
    await page.scan(storage)

    mockFetch({ [href]: { url: fileURL, lastModified: fileDate } })
    startDownload(page.resources, options)
    await waitForDownloads(1)
    expect(downloadedFileNames()).toEqual([expectedPath])
  })

  it("uses the updated date while the stored date still describes the previous version", async () => {
    const page = createCourse()
    const storage = createMemoryPageStorage({ options })
    mockFetch({ [href]: { url: fileURL, lastModified: original } })
    await page.scan(storage)

    mockFetch({ [href]: { url: fileURL, lastModified: updated } })
    await page.scan(storage)
    expect(page.resources[0].isUpdated).toBe(true)
    startDownload(page.resources, options)
    await waitForDownloads(1)
    expect(downloadedFileNames()).toEqual([updatedPath])
  })
})

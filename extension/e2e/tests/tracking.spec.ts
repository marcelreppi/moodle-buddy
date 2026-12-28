import fs from "node:fs"
import path from "node:path"

import { EXTENSION_DIR, expect, test } from "../support/fixtures"
import { BACKEND_HOST } from "../support/fakeMoodle"
import { MOODLE_ORIGIN } from "../support/site"

const COURSE = "/course/view.php?id=101"

test("opens the install page of the website and reports the installation", async ({
  extension,
  moodle,
}) => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(EXTENSION_DIR, "manifest.json"), "utf8")
  ) as { version: string }
  const { browserId } = await extension.storage()

  const installPage = new URL(extension.installPageUrl ?? "")
  expect(installPage.origin + installPage.pathname).toBe("https://moodlebuddy.com/install")
  expect(Object.fromEntries(installPage.searchParams)).toEqual({
    ref: "moodle-buddy-extension",
    utm_source: "moodle-buddy-extension",
    utm_medium: "extension",
    utm_campaign: "install",
    browserId,
    version: manifest.version,
    informationUrl: extension.url("pages/information/information.html"),
  })

  await expect.poll(() => moodle.trackedEvents()).toEqual(["install"])
  expect(moodle.backendCalls[0].payload).toMatchObject({
    event: "install",
    browser: "chrome",
    browserId,
    dev: false,
    version: manifest.version,
  })
})

test("sends usage data to the backend of the test build only", async ({ extension, moodle }) => {
  const page = await extension.openMoodlePage(COURSE)
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await popup.download()
  await extension.expectDownloads([
    "Marine Biology 101/Course syllabus.pdf",
    "Marine Biology 101/Lecture 1 slides.pdf",
    "Marine Biology 101/Lecture 2 slides.pdf",
    "Marine Biology 101/Plankton diagram.png",
    "Marine Biology 101/Reading pack.zip",
    "Marine Biology 101/Tide table.pdf",
    "Marine Biology 101/field-guide.pdf",
    "Marine Biology 101/reef-dive.mp4",
  ])

  await expect
    .poll(() => moodle.trackedEvents())
    .toEqual(["install", "view-course-page", "download-course-page-simple"])
  await expect
    .poll(() => moodle.backendCalls.map((c) => c.path).sort())
    .toEqual(["/download", "/event", "/event", "/event", "/page"])

  // Opening the popup sends one page report
  const pageReport = moodle.backendCalls.find((c) => c.path === "/page")?.payload
  expect(pageReport).toMatchObject({
    page: "course",
    url: `${MOODLE_ORIGIN}/course/view.php?id=100001`,
    dev: false,
  })
  // It shows how the page is built, but not what it says
  expect(pageReport?.content).toContain('id="region-main"')
  expect(pageReport?.content).toContain(`${MOODLE_ORIGIN}/mod/resource/view.php?id=`)
  expect(pageReport?.content).not.toMatch(/marine|biology|syllabus|lecture|plankton|reef/i)

  const download = moodle.backendCalls.find((c) => c.path === "/download")?.payload
  expect(download).toMatchObject({ fileCount: 8, errorCount: 0, interruptCount: 0 })

  // Whatever the extension sends, it sends to the fake backend
  expect(moodle.requests.filter((r) => r.method === "POST").map((r) => r.host)).toEqual(
    moodle.backendCalls.map(() => BACKEND_HOST)
  )
})

test("reports every change of an option once", async ({ extension, moodle }) => {
  const reportedChanges = () =>
    moodle.backendCalls
      .filter((call) => call.payload.event === "modify-options")
      .map((call) => call.payload.eventData)
  const videoSwitchedOff = { includeVideo: { old: true, new: false } }
  const videoSwitchedOn = { includeVideo: { old: false, new: true } }
  const imagesSwitchedOn = { includeImage: { old: false, new: true } }

  const options = await extension.openOptionsPage()
  await options.locator("#includeVideo").uncheck()
  await expect.poll(reportedChanges).toEqual([videoSwitchedOff])

  await options.locator("#includeVideo").check()
  await expect.poll(reportedChanges).toEqual([videoSwitchedOff, videoSwitchedOn])

  // Changes in quick succession that cancel each other out are not reported
  await options.locator("#includeAudio").uncheck()
  await options.locator("#includeAudio").check()
  await options.waitForTimeout(1000)

  await options.locator("#includeImage").check()
  await expect.poll(reportedChanges).toEqual([videoSwitchedOff, videoSwitchedOn, imagesSwitchedOn])
})

test("sends nothing once usage monitoring is switched off", async ({ extension, moodle }) => {
  const options = await extension.openOptionsPage()
  await options.getByLabel("Disable anonymized usage monitoring").check()
  await expect
    .poll(async () => (await extension.storage()).options.disableInteractionTracking)
    .toBe(true)
  // The options page reports a change of settings half a second later
  await options.waitForTimeout(1000)
  await options.close()
  const callsBefore = moodle.backendCalls.length

  const page = await extension.openMoodlePage(COURSE)
  const popup = await extension.openPopup(page)
  await popup.waitForScan()
  await popup.foldersCheckbox.uncheck()
  await popup.download()
  await expect.poll(() => extension.downloadedFiles()).toHaveLength(7)
  await popup.page.waitForTimeout(1000)

  expect(moodle.backendCalls.slice(callsBefore)).toEqual([])
})

import fs from "node:fs"
import path from "node:path"

import { SECTION_NUMBERING } from "../../src/shared/sectionNumbering"
import type { ExtensionStorage } from "../../src/types"
import { EXTERNAL_ORIGIN } from "../support/fakeMoodle"
import { EXTENSION_DIR, expect, test as base } from "../support/fixtures"
import { rewriteOrigin } from "../support/site"
import {
  DASHBOARD,
  MARINE_BIOLOGY_COURSE,
  STATISTICS_COURSE,
  STATISTICS_COURSE_UPDATE,
} from "../support/moodleFixture"

/**
 * The storage of version 1.59.0, written by that version itself on the fake Moodle: the
 * dashboard was visited, a file was added to "Statistics Basics", all files of "Marine Biology
 * 101" were downloaded and a few options were changed. Only the time of the last background scan
 * was edited, so that a scan is due after the update.
 */
const STORAGE_OF_VERSION_1_59 = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../fixtures/storage/v1.59.0.json"), "utf8")
) as ExtensionStorage

const COURSE_FIXTURE = path.resolve(__dirname, "../fixtures/moodle/course-101.html")
const NEXT_VERSION = "99.0.0"
const SCAN_TIMEOUT_MS = 20_000

const test = base.extend({
  extensionDir: async ({}, use, testInfo) => {
    const ownCopy = testInfo.outputPath("extension")
    fs.cpSync(EXTENSION_DIR, ownCopy, { recursive: true })
    await use(ownCopy)
  },
})

test.beforeEach(async ({ extension, extensionDir, moodle }) => {
  moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })
  await extension.replaceStorage(STORAGE_OF_VERSION_1_59)
  // Unlike version 1.59, the running version stores a section numbering when the options change
  await expect.poll(async () => (await extension.storage()).sectionNumbering).toBeDefined()
  await extension.removeFromStorage("sectionNumbering")
  await extension.update(extensionDir, NEXT_VERSION)
  await expect
    .poll(() => extension.context.pages().map((page) => page.url()))
    .toContain(extension.url("pages/update/update.html"))
})

test("an update from 1.59 keeps the settings and everything the user has seen", async ({
  extension,
}) => {
  const storage = await extension.storage()
  const { options, ...otherValues } = STORAGE_OF_VERSION_1_59
  expect(storage).toMatchObject(otherValues)
  expect(storage.options).toEqual({ ...options, warnAboutMissingLogin: true })
  expect(storage.sectionNumbering).toBe(SECTION_NUMBERING.COURSE)

  const dashboard = await extension.openMoodlePage(DASHBOARD)
  const dashboardPopup = await extension.openPopup(dashboard)
  await dashboardPopup.waitForCourses()
  await expect(dashboardPopup.page.getByText("No new updates")).toHaveCount(2)
  await expect(dashboardPopup.courseCard("Statistics Basics")).toContainText("1 new resource")
  await expect.poll(() => extension.badgeText(dashboard)).toBe("1")
})

test("the first background scan after an update from 1.59 finds only what is new", async ({
  extension,
}) => {
  await extension.setStorage({ nUpdates: 0 })
  const website = await extension.context.newPage()
  await website.goto(EXTERNAL_ORIGIN)

  await expect
    .poll(async () => (await extension.storage()).nUpdates, { timeout: SCAN_TIMEOUT_MS })
    .toBe(1)
  await expect.poll(() => extension.badgeText()).toBe("1")
})

test("downloads after an update from 1.59 go to the same folders and files", async ({
  extension,
  moodle,
}) => {
  // Version 1.59 did not count empty sections. Moodle does: here "Week 2" is its section 5.
  const courseHTML = rewriteOrigin(fs.readFileSync(COURSE_FIXTURE, "utf8"), undefined)
  const courseWithEmptySections = courseHTML
    .replace('id="section-2"', 'id="section-5"')
    .replace('data-sectionid="2"', 'data-sectionid="5"')
    .replace('data-number="2"', 'data-number="5"')
  moodle.override(MARINE_BIOLOGY_COURSE, { body: courseWithEmptySections })

  const page = await extension.openMoodlePage(MARINE_BIOLOGY_COURSE)
  const popup = await extension.openPopup(page)
  const { resources, activities } = await popup.scanResult()
  const updates = [...resources, ...activities].filter(
    (item) => item.isNew || item.isUpdated || item.isReappeared
  )
  expect(updates).toEqual([])

  await popup.download()
  await extension.expectDownloads([
    "Marine Biology 101/01_General/Course syllabus.pdf",
    "Marine Biology 101/02_Week 1 Plankton/Lecture 1 slides.pdf",
    "Marine Biology 101/02_Week 1 Plankton/Plankton diagram.png",
    "Marine Biology 101/02_Week 1 Plankton/Reading pack.zip",
    "Marine Biology 101/02_Week 1 Plankton/Tide table.pdf",
    "Marine Biology 101/02_Week 1 Plankton/field-guide.pdf",
    "Marine Biology 101/03_Week 2 Coral reefs/Lecture 2 slides.pdf",
    "Marine Biology 101/03_Week 2 Coral reefs/reef-dive.mp4",
  ])
})

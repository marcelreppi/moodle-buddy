import fs from "node:fs"
import path from "node:path"

import { USAGE_DATA_CHOICE } from "../../../src/shared/firefoxDataConsent"
import { SECTION_NUMBERING } from "../../../src/shared/sectionNumbering"
import type { ExtensionStorage } from "../../../src/types"
import { listFiles } from "../../support/extension"
import {
  DASHBOARD,
  MARINE_BIOLOGY_COURSE,
  STATISTICS_COURSE,
  STATISTICS_COURSE_UPDATE,
} from "../../support/moodleFixture"
import {
  CONSENT_PAGE_PATH,
  FIREFOX_EXTENSION_DIR,
  UPDATE_PAGE_PATH,
  expect,
  test as base,
  writeManifestVersion,
} from "../support/fixtures"

const STORAGE_OF_VERSION_1_59 = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../../fixtures/storage/v1.59.0.json"), "utf8")
) as ExtensionStorage

const PREVIOUS_VERSION = "1.59.0"
const NEXT_VERSION = "99.0.0"
const EXPECTED_NO_UPDATE_COURSE_COUNT = 2
const EXPECTED_CONSENT_CALL_COUNT = 1
const EXPECTED_DOWNLOAD_TOTAL_AFTER_COURSE = 16
const BACKEND_OBSERVATION_WINDOW_MS = 1_000

const SEND_USAGE_DATA_BUTTON = "Send usage data"
const DO_NOT_SEND_BUTTON = "Do not send"
const DOWNLOAD_BUTTON = "Download"
const DASHBOARD_READY_TEXT = "Download all"
const STATISTICS_COURSE_NAME = "Statistics Basics"
const NO_NEW_UPDATES_TEXT = "No new updates"
const NEW_RESOURCE_TEXT = "1 new resource"
const COURSE_SCAN_SUMMARY = "8 resources available for download"
const CONSENT_SAVED_TEXT = "Your choice is saved"
const CONSENT_DECLINED_TEXT = "Moodle Buddy does not send usage data."
const EXPECTED_BADGE_COUNT = "1"
const ALLOW_TRACKING_EVENT = "allow-tracking"

const EXPECTED_SECTION_DOWNLOADS = [
  "Marine Biology 101/01_General/Course syllabus.pdf",
  "Marine Biology 101/02_Week 1 Plankton/Lecture 1 slides.pdf",
  "Marine Biology 101/02_Week 1 Plankton/Plankton diagram.png",
  "Marine Biology 101/02_Week 1 Plankton/Reading pack.zip",
  "Marine Biology 101/02_Week 1 Plankton/Tide table.pdf",
  "Marine Biology 101/02_Week 1 Plankton/field-guide.pdf",
  "Marine Biology 101/03_Week 2 Coral reefs/Lecture 2 slides.pdf",
  "Marine Biology 101/03_Week 2 Coral reefs/reef-dive.mp4",
]

function wait(durationMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, durationMs))
}

const test = base.extend({
  extensionDir: async ({}, use, testInfo) => {
    const extensionCopyDir = testInfo.outputPath("extension")
    fs.cpSync(FIREFOX_EXTENSION_DIR, extensionCopyDir, { recursive: true })
    writeManifestVersion(extensionCopyDir, PREVIOUS_VERSION)
    await use(extensionCopyDir)
  },
})

test.beforeEach(async ({ extension, extensionDir, moodle }) => {
  await expect.poll(() => extension.storage()).toHaveProperty("options")
  moodle.override(STATISTICS_COURSE, { file: STATISTICS_COURSE_UPDATE })

  await extension.replaceStorage(STORAGE_OF_VERSION_1_59)
  // Unlike version 1.59, the running version stores a section numbering when the options change
  await expect.poll(async () => (await extension.storage()).sectionNumbering).toBeDefined()
  await extension.removeFromStorage("sectionNumbering")

  await extension.update(extensionDir, NEXT_VERSION)
  await expect.poll(() => extension.hasOpenedExtensionPage(UPDATE_PAGE_PATH)).toBe(true)
  await expect.poll(() => extension.hasOpenedExtensionPage(CONSENT_PAGE_PATH)).toBe(true)
})

test("keeps settings, seen state, and sends allow-tracking only after consent", async ({
  extension,
  moodle,
}) => {
  expect(moodle.backendCalls).toEqual([])

  const storage = await extension.storage()
  const { options, ...otherValues } = STORAGE_OF_VERSION_1_59
  expect(storage).toMatchObject(otherValues)
  expect(storage.options).toEqual({ ...options, warnAboutMissingLogin: true })
  expect(storage.sectionNumbering).toBe(SECTION_NUMBERING.COURSE)

  const dashboardPopup = await extension.openPopupOn(DASHBOARD)
  await expect.poll(() => dashboardPopup.text()).toContain(DASHBOARD_READY_TEXT)
  const courseCards = await dashboardPopup.courseCards()
  const statisticsCard = courseCards.find((card) => card.name === STATISTICS_COURSE_NAME)
  const otherCards = courseCards.filter((card) => card.name !== STATISTICS_COURSE_NAME)
  expect(statisticsCard?.text).toContain(NEW_RESOURCE_TEXT)
  expect(otherCards).toHaveLength(EXPECTED_NO_UPDATE_COURSE_COUNT)
  for (const card of otherCards) {
    expect(card.text).toContain(NO_NEW_UPDATES_TEXT)
  }
  await expect.poll(() => extension.badgeText(DASHBOARD)).toBe(EXPECTED_BADGE_COUNT)

  expect(moodle.backendCalls).toEqual([])

  const consentTab = await extension.waitForConsentTab()
  await consentTab.clickButton(SEND_USAGE_DATA_BUTTON)
  await expect.poll(() => consentTab.text()).toContain(CONSENT_SAVED_TEXT)

  await expect.poll(() => moodle.trackedEvents()).toEqual([ALLOW_TRACKING_EVENT])
  expect(moodle.backendCalls).toHaveLength(EXPECTED_CONSENT_CALL_COUNT)
  expect(moodle.backendCalls[0].payload).toMatchObject({
    event: ALLOW_TRACKING_EVENT,
    browserId: STORAGE_OF_VERSION_1_59.browserId,
  })
  await expect
    .poll(async () => (await extension.storage()).firefoxUsageDataChoice)
    .toBe(USAGE_DATA_CHOICE.WITH_BROWSER_ID)
})

test("keeps backend calls empty when usage data is declined on update", async ({
  extension,
  moodle,
}) => {
  expect(moodle.backendCalls).toEqual([])

  const consentTab = await extension.waitForConsentTab()
  await consentTab.clickButton(DO_NOT_SEND_BUTTON)
  await expect.poll(() => consentTab.text()).toContain(CONSENT_DECLINED_TEXT)
  await expect
    .poll(async () => (await extension.storage()).firefoxUsageDataChoice)
    .toBe(USAGE_DATA_CHOICE.NOTHING)

  const coursePopup = await extension.openPopupOn(MARINE_BIOLOGY_COURSE)
  await expect.poll(() => coursePopup.text()).toContain(COURSE_SCAN_SUMMARY)
  await coursePopup.clickButton(DOWNLOAD_BUTTON)

  await expect
    .poll(async () => (await extension.downloadProgressMessages()).at(-1)?.isDone)
    .toBe(true)
  await expect
    .poll(() => listFiles(extension.downloadsDir))
    .toEqual([...EXPECTED_SECTION_DOWNLOADS].sort())
  await expect
    .poll(async () => (await extension.storage()).totalDownloadedFiles)
    .toBe(EXPECTED_DOWNLOAD_TOTAL_AFTER_COURSE)

  await wait(BACKEND_OBSERVATION_WINDOW_MS)
  expect(moodle.backendCalls).toEqual([])
})

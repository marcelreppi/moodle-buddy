import { DOWNLOAD_FAILURE_EXPLANATION } from "../../../src/shared/downloadFailure"
import { listFiles } from "../../support/extension"
import { MARINE_BIOLOGY_COURSE } from "../../support/moodleFixture"
import { MOODLE_ORIGIN } from "../../support/site"
import { expect, test } from "../support/fixtures"

const LOGIN_PAGE_URL = `${MOODLE_ORIGIN}/login/index.php`
const COURSE_SYLLABUS_PATH = "/mod/resource/view.php?id=1002"
const FIELD_GUIDE_PATH = "/pluginfile.php/6008/mod_label/intro/field-guide.pdf"

const DOWNLOAD_BUTTON = "Download"
const CANCEL_BUTTON = "Cancel"
const SEND_USAGE_DATA_BUTTON = "Send usage data"
const DETAILED_TAB_LABEL = "Detailed"
const SELECTION_TAB_SELECTOR = ".tab"
const FAILURE_SUMMARY_SELECTOR = "summary"
const FIELD_GUIDE_NAME = "field-guide.pdf"
const COURSE_SYLLABUS_NAME = "Course syllabus"
const COURSE_SCAN_SUMMARY = "8 resources available for download"

const ALLOW_TRACKING_EVENT = "allow-tracking"
const DOWNLOAD_BACKEND_PATH = "/download"
const LOG_BACKEND_PATH = "/log"
const EXPECTED_SUCCESSFUL_DOWNLOAD_COUNT = 6
const EXPECTED_FAILED_DOWNLOAD_COUNT = 2
const EXPECTED_REQUEST_COUNT = 1

const EXPECTED_FILES_WITHOUT_FAILURES = [
  "Marine Biology 101/Lecture 1 slides.pdf",
  "Marine Biology 101/Lecture 2 slides.pdf",
  "Marine Biology 101/Plankton diagram.png",
  "Marine Biology 101/Reading pack.zip",
  "Marine Biology 101/Tide table.pdf",
  "Marine Biology 101/reef-dive.mp4",
]

const EXPECTED_LOG_UNKNOWN_WEB_PAGE = "Got a web page instead of the file: UNKNOWN_WEB_PAGE"
const EXPECTED_LOG_LOGIN_PAGE = "Could not resolve file: LOGIN_PAGE"
const LOGIN_REQUIRED_HEADING = "Moodle asked you to log in again"
const FAILED_DOWNLOAD_SUMMARY = "2 files couldn't be downloaded"
const INTERRUPTED_DOWNLOAD_STATE = "interrupted"
const HELD_RESPONSE_BODY = "late"
const PDF_CONTENT_TYPE = "application/pdf"

test("discards wrong-content downloads and reports login-required and unknown-web-page failures", async ({
  extension,
  moodle,
}) => {
  await expect.poll(() => extension.storage()).toHaveProperty("options")

  const consentPage = await extension.openConsentPage()
  await consentPage.clickButton(SEND_USAGE_DATA_BUTTON)
  await expect.poll(() => moodle.trackedEvents()).toEqual([ALLOW_TRACKING_EVENT])

  moodle.override(COURSE_SYLLABUS_PATH, { redirect: LOGIN_PAGE_URL })
  // Direct pluginfile links go straight to chrome.downloads; Firefox has no finalUrl on
  // DownloadItem, so a redirect to an HTML page exercises the UNKNOWN_WEB_PAGE path.
  moodle.override(FIELD_GUIDE_PATH, { redirect: LOGIN_PAGE_URL })

  const coursePopup = await extension.openPopupOn(MARINE_BIOLOGY_COURSE)
  await expect.poll(() => coursePopup.text()).toContain(COURSE_SCAN_SUMMARY)

  await coursePopup.clickButton(DOWNLOAD_BUTTON)

  await expect
    .poll(async () =>
      (await extension.downloadProgressMessages()).find((message) => message.isDone)
    )
    .toMatchObject({
      isDone: true,
      completed: EXPECTED_SUCCESSFUL_DOWNLOAD_COUNT,
      errors: EXPECTED_FAILED_DOWNLOAD_COUNT,
    })

  expect(listFiles(extension.downloadsDir)).toEqual([...EXPECTED_FILES_WITHOUT_FAILURES].sort())
  await expect.poll(() => coursePopup.text()).toContain(LOGIN_REQUIRED_HEADING)
  await expect.poll(() => coursePopup.text()).toContain(FAILED_DOWNLOAD_SUMMARY)

  await coursePopup.clickSelector(FAILURE_SUMMARY_SELECTOR)
  await expect
    .poll(() => coursePopup.downloadFailureGroups())
    .toEqual({
      [DOWNLOAD_FAILURE_EXPLANATION.LOGIN_REQUIRED]: [COURSE_SYLLABUS_NAME],
      [DOWNLOAD_FAILURE_EXPLANATION.WEB_PAGE]: [FIELD_GUIDE_NAME],
    })

  await expect
    .poll(() => moodle.backendCalls.find((call) => call.path === DOWNLOAD_BACKEND_PATH)?.payload)
    .toMatchObject({
      fileCount: EXPECTED_SUCCESSFUL_DOWNLOAD_COUNT,
      errorCount: EXPECTED_FAILED_DOWNLOAD_COUNT,
    })

  const loggedErrors = () =>
    moodle.backendCalls
      .filter((call) => call.path === LOG_BACKEND_PATH)
      .map((call) => call.payload.errorMessage)
  await expect.poll(loggedErrors).toContain(EXPECTED_LOG_UNKNOWN_WEB_PAGE)
  await expect.poll(loggedErrors).toContain(EXPECTED_LOG_LOGIN_PAGE)
})

test("cancels an in-progress download without saving the file", async ({ extension, moodle }) => {
  await expect.poll(() => extension.storage()).toHaveProperty("options")

  let releaseDownload!: () => void
  const holdResponse = new Promise<void>((resolve) => {
    releaseDownload = resolve
  })
  moodle.override(FIELD_GUIDE_PATH, {
    waitFor: holdResponse,
    body: HELD_RESPONSE_BODY,
    contentType: PDF_CONTENT_TYPE,
  })

  try {
    const coursePopup = await extension.openPopupOn(MARINE_BIOLOGY_COURSE)
    await expect.poll(() => coursePopup.text()).toContain(COURSE_SCAN_SUMMARY)

    await coursePopup.clickText(SELECTION_TAB_SELECTOR, DETAILED_TAB_LABEL)
    await coursePopup.selectResourceCheckbox(FIELD_GUIDE_NAME)
    await coursePopup.clickButton(DOWNLOAD_BUTTON)

    await expect
      .poll(() => moodle.requestsTo(FIELD_GUIDE_PATH))
      .toHaveLength(EXPECTED_REQUEST_COUNT)
    await coursePopup.clickButton(CANCEL_BUTTON)

    await expect
      .poll(async () => (await extension.downloadProgressMessages()).at(-1)?.isDone)
      .toBe(true)
  } finally {
    releaseDownload()
  }

  await expect.poll(() => extension.downloadStates()).toEqual([INTERRUPTED_DOWNLOAD_STATE])
  expect(listFiles(extension.downloadsDir)).toEqual([])
})

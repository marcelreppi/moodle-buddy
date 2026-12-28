import { describe, expect, it, vi } from "vitest"

import { NO_FILE_REASON, getWrongContentReason } from "../src/background-scripts/downloader"
import { sendDownloadData, sendLog } from "../src/background-scripts/tracker"
import { COMMANDS } from "../src/shared/constants"
import defaultExtensionOptions from "../src/shared/defaultExtensionOptions"
import { DOWNLOAD_FAILURE } from "../src/shared/downloadFailure"
import type { DownloadMessage, Resource } from "../src/types"
import {
  COURSE_LINK,
  MOODLE,
  chromeDownloadMock,
  folderResource,
  htmlPage,
  lastProgress,
  mockFetch,
  pluginFile,
  startDownload,
  waitForDownloads,
} from "./support"

// Registered once when the downloader module is loaded, before recorded calls are cleared
const onDownloadChanged = vi.mocked(chrome.downloads.onChanged.addListener).mock.calls[0][0]
const onMessage = vi.mocked(chrome.runtime.onMessage.addListener).mock.calls[0][0] as unknown as (
  message: unknown
) => Promise<void>

let messageId = 0
async function startDownloadByMessage(resources: Resource[]) {
  await onMessage({
    command: COMMANDS.DOWNLOAD,
    id: `wrong-content-${messageId++}`,
    courseLink: COURSE_LINK,
    courseName: "Physics",
    courseShortcut: "PHY",
    resources,
    options: defaultExtensionOptions,
  } satisfies DownloadMessage)
}

/** What the browser reports about a finished download, by download id. */
function browserSaved(items: Record<number, Partial<chrome.downloads.DownloadItem>>) {
  vi.mocked(chrome.downloads.search).mockImplementation(async (query) => [
    { fileSize: 100, ...items[query.id as number] } as chrome.downloads.DownloadItem,
  ])
}

function complete(id: number) {
  return onDownloadChanged({ id, state: { current: "complete", previous: "in_progress" } })
}

const FILE = `${MOODLE}/pluginfile.php/11/mod_label/intro/handout.pdf`
const ARCHIVE = `${MOODLE}/mod/folder/download_folder.php?id=41`
const LOGIN_PAGE = { mime: "text/html", finalUrl: `${MOODLE}/login/index.php` }

describe("Telling a web page from the file that was asked for", () => {
  it("accepts a file", () => {
    expect(getWrongContentReason(FILE, { mime: "application/pdf", finalUrl: FILE })).toBeUndefined()
  })

  it("recognises the login page of Moodle", () => {
    expect(getWrongContentReason(FILE, LOGIN_PAGE)).toBe(NO_FILE_REASON.LOGIN_PAGE)
  })

  it("recognises a single sign-on page of Moodle", () => {
    const finalUrl = `${MOODLE}/auth/shibboleth/index.php`
    expect(getWrongContentReason(FILE, { mime: "text/html", finalUrl })).toBe(
      NO_FILE_REASON.LOGIN_PAGE
    )
  })

  it("recognises a single sign-on page of another site", () => {
    const finalUrl = "https://idp.example.edu/idp/profile/SAML2/Redirect/SSO"
    expect(getWrongContentReason(FILE, { mime: "text/html", finalUrl })).toBe(
      NO_FILE_REASON.EXTERNAL_PAGE
    )
  })

  it("recognises another Moodle page, for example an error page", () => {
    const finalUrl = `${MOODLE}/course/view.php?id=1`
    expect(getWrongContentReason(FILE, { mime: "text/html; charset=utf-8", finalUrl })).toBe(
      NO_FILE_REASON.OTHER_MOODLE_PAGE
    )
  })

  it("recognises the login page in place of the archive of a folder", () => {
    expect(getWrongContentReason(ARCHIVE, LOGIN_PAGE)).toBe(NO_FILE_REASON.LOGIN_PAGE)
  })

  it("accepts a web page that Moodle stores as a file", () => {
    const page = `${MOODLE}/pluginfile.php/11/mod_resource/content/1/notes.html`
    expect(getWrongContentReason(page, { mime: "text/html", finalUrl: page })).toBeUndefined()
    // Moodle adds parameters to the address of a file now and then
    const finalUrl = `${page}?forcedownload=1`
    expect(getWrongContentReason(page, { mime: "text/html", finalUrl })).toBeUndefined()
  })

  it("does not judge files outside of Moodle", () => {
    const paper = "https://example.org/files/paper.pdf"
    const finalUrl = "https://example.org/paper-has-moved"
    expect(getWrongContentReason(paper, { mime: "text/html", finalUrl })).toBeUndefined()
  })

  describe("when the browser does not tell where the content came from", () => {
    it("recognises a web page in place of a file of another type", () => {
      expect(getWrongContentReason(FILE, { mime: "text/html" })).toBe(
        NO_FILE_REASON.UNKNOWN_WEB_PAGE
      )
      expect(getWrongContentReason(ARCHIVE, { mime: "text/html" })).toBe(
        NO_FILE_REASON.UNKNOWN_WEB_PAGE
      )
    })

    it("accepts a web page that was asked for as one", () => {
      const page = `${MOODLE}/pluginfile.php/11/mod_resource/content/1/notes.html?forcedownload=1`
      expect(getWrongContentReason(page, { mime: "text/html" })).toBeUndefined()
    })

    it("accepts a file", () => {
      expect(getWrongContentReason(FILE, { mime: "application/pdf" })).toBeUndefined()
    })
  })
})

describe("A download that turns out to be a web page", () => {
  it("is deleted and counted as failed", async () => {
    browserSaved({ 1: LOGIN_PAGE })
    await startDownloadByMessage([pluginFile({ href: FILE })])
    await waitForDownloads(1)

    await complete(1)

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, total: 0, completed: 0, errors: 1 })
    })
    expect(chrome.downloads.removeFile).toHaveBeenCalledWith(1)
    expect(chrome.downloads.erase).toHaveBeenCalledWith({ id: 1 })
    expect(sendLog).toHaveBeenCalledWith({
      errorMessage: "Got a web page instead of the file: LOGIN_PAGE",
      url: FILE,
    })
    expect(sendDownloadData).toHaveBeenCalledWith(
      expect.objectContaining({ fileCount: 0, byteCount: 0, errorCount: 1 })
    )
  })

  it("does not take the files with it that arrived", async () => {
    const second = `${MOODLE}/pluginfile.php/12/mod_label/intro/slides.pdf`
    browserSaved({ 1: LOGIN_PAGE, 2: { mime: "application/pdf", finalUrl: second } })
    await startDownloadByMessage([pluginFile({ href: FILE }), pluginFile({ href: second })])
    await waitForDownloads(2)

    await complete(1)
    await complete(2)

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, total: 1, completed: 1, errors: 1 })
    })
    expect(chrome.downloads.removeFile).toHaveBeenCalledTimes(1)
    expect(sendDownloadData).toHaveBeenCalledWith(
      expect.objectContaining({ fileCount: 1, byteCount: 100, errorCount: 1 })
    )
  })

  it("still counts as failed when the browser cannot delete it", async () => {
    browserSaved({ 1: LOGIN_PAGE })
    vi.mocked(chrome.downloads.removeFile).mockRejectedValue(new Error("Download file deleted"))
    vi.mocked(chrome.downloads.erase).mockRejectedValue(new Error("Invalid download id"))
    await startDownloadByMessage([pluginFile({ href: FILE })])
    await waitForDownloads(1)

    await complete(1)

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, total: 0, errors: 1 })
    })
  })

  it("keeps a file as it is when the browser reports nothing about it", async () => {
    vi.mocked(chrome.downloads.search).mockImplementation(async () => [])
    await startDownloadByMessage([pluginFile({ href: FILE })])
    await waitForDownloads(1)

    await complete(1)

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, total: 1, completed: 1, errors: 0 })
    })
    expect(chrome.downloads.removeFile).not.toHaveBeenCalled()
  })
})

describe("A folder whose page cannot be opened", () => {
  const folder = folderResource()

  it.each([
    "https://sso.example.org/login",
    `https://sso.example.org/login?target=${folder.href}`,
    `${MOODLE}/login/index.php?wantsurl=${folder.href}`,
  ])("asks for a login when Moodle redirects to %s", async (loginPage) => {
    mockFetch({ [folder.href]: { url: loginPage, body: htmlPage("") } })

    startDownload([folder])

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, errors: 1, loginRequired: true })
    })
  })

  it("fails when Moodle redirects to the course instead of saving the files of the course", async () => {
    const file = `${MOODLE}/pluginfile.php/11/mod_resource/content/1/lecture.pdf`
    mockFetch({ [folder.href]: { url: COURSE_LINK, body: htmlPage(`<a href="${file}">1</a>`) } })

    startDownload([folder])

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, errors: 1, loginRequired: false })
    })
    expect(chrome.downloads.download).not.toHaveBeenCalled()
  })

  it("fails when Moodle answers with an error", async () => {
    mockFetch({ [folder.href]: { status: 404, body: htmlPage("") } })

    startDownload([folder])

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({
        isDone: true,
        errors: 1,
        failure: { name: folder.name, reason: DOWNLOAD_FAILURE.NOT_FOUND },
      })
    })
  })

  it("is downloaded when Moodle moved the folder page to HTTPS", async () => {
    const file = `${MOODLE}/pluginfile.php/41/mod_folder/content/0/sheet.pdf`
    const oldHref = folder.href.replace("https:", "http:")
    mockFetch({ [oldHref]: { url: folder.href, body: htmlPage(`<a href="${file}">sheet</a>`) } })

    startDownload([folderResource({ href: oldHref })])

    await waitForDownloads(1)
  })
})

describe("A folder whose page is answered with the login page", () => {
  it("counts as failed instead of passing as an empty folder", async () => {
    const folder = folderResource()
    mockFetch({
      [folder.href]: {
        url: `${MOODLE}/login/index.php`,
        body: htmlPage('<form id="login"><input name="username"></form>'),
      },
    })

    await startDownloadByMessage([folder])

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, total: 0, completed: 0, errors: 1 })
    })
    expect(chromeDownloadMock).not.toHaveBeenCalled()
    expect(sendLog).toHaveBeenCalledWith(
      expect.objectContaining({
        errorMessage: "Could not resolve file: LOGIN_PAGE",
        url: folder.href,
      })
    )
  })
})

describe("The progress that the popup receives", () => {
  it("says that Moodle asked to log in when a download turned out to be the login page", async () => {
    browserSaved({ 1: LOGIN_PAGE })
    await startDownloadByMessage([pluginFile({ href: FILE })])
    await waitForDownloads(1)
    expect(lastProgress()).toMatchObject({ loginRequired: false })

    await complete(1)

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, loginRequired: true })
    })
  })

  it("says that Moodle asked to log in when a page was answered with the login page", async () => {
    const folder = folderResource()
    mockFetch({ [folder.href]: { url: `${MOODLE}/login/index.php`, body: htmlPage("") } })

    await startDownloadByMessage([folder])

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, loginRequired: true })
    })
  })

  it("keeps saying it while the other files arrive", async () => {
    const second = `${MOODLE}/pluginfile.php/12/mod_label/intro/slides.pdf`
    browserSaved({ 1: LOGIN_PAGE, 2: { mime: "application/pdf", finalUrl: second } })
    await startDownloadByMessage([pluginFile({ href: FILE }), pluginFile({ href: second })])
    await waitForDownloads(2)

    await complete(1)
    await complete(2)

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, completed: 1, loginRequired: true })
    })
  })

  it("does not say it when a file failed for another reason", async () => {
    const finalUrl = `${MOODLE}/course/view.php?id=1`
    browserSaved({ 1: { mime: "text/html", finalUrl } })
    await startDownloadByMessage([pluginFile({ href: FILE })])
    await waitForDownloads(1)

    await complete(1)

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, errors: 1, loginRequired: false })
    })
  })

  it("does not say it when all files arrived", async () => {
    browserSaved({ 1: { mime: "application/pdf", finalUrl: FILE } })
    await startDownloadByMessage([pluginFile({ href: FILE })])
    await waitForDownloads(1)

    await complete(1)

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, completed: 1, loginRequired: false })
    })
  })
})

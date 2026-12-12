import { describe, expect, it, vi } from "vitest"

import {
  MOODLE,
  chromeDownloadMock,
  downloadedFileNames,
  downloadedURLs,
  folderResource,
  htmlPage,
  lastProgress,
  mockFetch,
  settle,
  startDownload,
  waitForDownloads,
} from "./support"

const FOLDER_FILES = `${MOODLE}/pluginfile.php/41/mod_folder/content/2`

describe("Downloading the files of a folder page", () => {
  it("does not download the site icon and other files outside of the main region", async () => {
    mockFetch({
      [folderResource().href]: {
        body: `<!DOCTYPE html><html><head>
            <link rel="shortcut icon" href="//moodle.example.edu/pluginfile.php/1/theme_boost/favicon/1700000000/favicon.ico" />
          </head><body>
            <nav><a href="${MOODLE}/pluginfile.php/1/core_admin/logo/0x200/1700000000/logo.png">Home</a></nav>
            <div id="region-main">
              <a href="${FOLDER_FILES}/sheet%201.pdf?forcedownload=1">sheet 1.pdf</a>
            </div>
            <footer><a href="${MOODLE}/pluginfile.php/1/tool_policy/policy.pdf">Policy</a></footer>
          </body></html>`,
      },
    })

    startDownload([folderResource()])

    await waitForDownloads(1)
    await settle()
    expect(downloadedURLs()).toEqual([`${FOLDER_FILES}/sheet%201.pdf?forcedownload=1`])
    expect(downloadedFileNames()).toEqual(["Physics/Exercises/sheet 1.pdf"])
    expect(lastProgress()).toMatchObject({ total: 1, errors: 0 })
  })

  it("makes relative file links absolute", async () => {
    mockFetch({
      [folderResource().href]: {
        body: htmlPage(`
          <a href="/pluginfile.php/41/mod_folder/content/2/sheet.pdf">sheet.pdf</a>
          <a href="//moodle.example.edu/pluginfile.php/41/mod_folder/content/2/notes.pdf">notes.pdf</a>
        `),
      },
    })

    startDownload([folderResource()])

    await waitForDownloads(2)
    expect(downloadedURLs()).toEqual([`${FOLDER_FILES}/sheet.pdf`, `${FOLDER_FILES}/notes.pdf`])
    expect(downloadedFileNames()).toEqual([
      "Physics/Exercises/sheet.pdf",
      "Physics/Exercises/notes.pdf",
    ])
  })

  it("keeps the encoding of special characters in file links", async () => {
    mockFetch({
      [folderResource().href]: {
        body: htmlPage(`
          <a href="${FOLDER_FILES}/C%2B%2B%20notes%20%231%2C%20part%20A%26B.pdf">C++ notes</a>
          <a href="${FOLDER_FILES}/%C3%9Cbung%201.pdf">Übung 1</a>
          <a href="${FOLDER_FILES}/Lösung 1.pdf">Lösung 1</a>
        `),
      },
    })

    startDownload([folderResource()])

    await waitForDownloads(3)
    expect(downloadedURLs()).toEqual([
      `${FOLDER_FILES}/C%2B%2B%20notes%20%231%2C%20part%20A%26B.pdf`,
      `${FOLDER_FILES}/%C3%9Cbung%201.pdf`,
      `${FOLDER_FILES}/L%C3%B6sung%201.pdf`,
    ])
    expect(downloadedFileNames()).toEqual([
      "Physics/Exercises/C++ notes #1, part A&B.pdf",
      "Physics/Exercises/Übung 1.pdf",
      "Physics/Exercises/Lösung 1.pdf",
    ])
  })

  it("searches the whole page body when there is no main region", async () => {
    mockFetch({
      [folderResource().href]: {
        body: `<html><head>
            <link rel="icon" href="//moodle.example.edu/pluginfile.php/1/theme_boost/favicon/1/favicon.ico" />
          </head><body><a href="${FOLDER_FILES}/sheet.pdf">sheet.pdf</a></body></html>`,
      },
    })

    startDownload([folderResource()])

    await waitForDownloads(1)
    await settle()
    expect(downloadedURLs()).toEqual([`${FOLDER_FILES}/sheet.pdf`])
  })

  it("finishes without a download when only the site icon is a file", async () => {
    mockFetch({
      [folderResource().href]: {
        body: htmlPage(
          "<p>This folder is empty</p>",
          `<link rel="shortcut icon" href="//moodle.example.edu/pluginfile.php/1/theme_boost/favicon/1/favicon.ico" />`
        ),
      },
    })

    startDownload([folderResource()])

    await vi.waitFor(() => {
      expect(lastProgress()).toMatchObject({ isDone: true, total: 0, errors: 0 })
    })
    expect(chromeDownloadMock).not.toHaveBeenCalled()
  })
})

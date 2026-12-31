import { describe, expect, it, vi } from "vitest"

import { NO_FILE_REASON } from "../src/background-scripts/downloader"
import { sendLog } from "../src/background-scripts/tracker"
import type { ExtensionOptions, FileResource } from "../src/types"
import {
  FakeResponse,
  MOODLE,
  chromeDownloadMock,
  downloadedFileNames,
  downloadedURLs,
  fileResource,
  htmlPage,
  lastProgress,
  mockFetch,
  settle,
  startDownload,
  urlResource,
  waitForDownloads,
} from "./support"

// Moodle shows such a link with the icon of a web page
const WEBSITE_LINK = urlResource({ linksToFile: false })
const FILE_URL = `${MOODLE}/pluginfile.php/21/mod_resource/content/1/handout.pdf`

async function expectNoDownload(
  resource: FileResource,
  routes: Record<string, FakeResponse>,
  expected: { errors: number; reason?: string }
) {
  mockFetch(routes)

  startDownload([resource])

  await vi.waitFor(() => {
    expect(lastProgress()).toMatchObject({ isDone: true, total: 0, errors: expected.errors })
  })
  await settle()
  expect(chromeDownloadMock).not.toHaveBeenCalled()
  if (expected.reason) {
    expect(sendLog).toHaveBeenCalledWith({
      errorMessage: `Could not resolve file: ${expected.reason}`,
      url: resource.href,
      fileName: undefined,
    })
  } else {
    expect(sendLog).not.toHaveBeenCalled()
  }
}

async function expectDownload(
  resource: FileResource,
  routes: Record<string, FakeResponse>,
  expected: { url: string; fileName: string },
  options: Partial<ExtensionOptions> = {}
) {
  mockFetch(routes)

  startDownload([resource], options)

  await waitForDownloads(1)
  expect(downloadedURLs()).toEqual([expected.url])
  expect(downloadedFileNames()).toEqual([`Physics/${expected.fileName}`])
}

describe("A file request that is answered with a web page", () => {
  it("fails when Moodle redirects to its login page", async () => {
    await expectNoDownload(
      fileResource(),
      {
        [fileResource().href]: {
          url: `${MOODLE}/login/index.php`,
          body: htmlPage(`<form id="login"><input type="password" name="password" /></form>`),
        },
      },
      { errors: 1, reason: NO_FILE_REASON.LOGIN_PAGE }
    )
  })

  it("fails when Moodle redirects to its own single sign-on page", async () => {
    await expectNoDownload(
      urlResource(),
      {
        [urlResource().href]: {
          url: `${MOODLE}/auth/saml2/login.php?wants=x`,
          body: htmlPage(""),
        },
      },
      { errors: 1, reason: NO_FILE_REASON.LOGIN_PAGE }
    )
  })

  it("fails when Moodle redirects to a single sign-on page of another site", async () => {
    await expectNoDownload(
      fileResource(),
      {
        [fileResource().href]: {
          url: "https://sso.example.org/oauth2/authorise?client_id=moodle&state=abc",
          body: "<html><body><form></form></body></html>",
        },
      },
      { errors: 1, reason: NO_FILE_REASON.EXTERNAL_PAGE }
    )
  })

  it("fails when the Moodle file page contains no file", async () => {
    await expectNoDownload(
      fileResource(),
      {
        [fileResource().href]: {
          body: htmlPage(`<div class="alert">This file is not available yet.</div>`),
        },
      },
      { errors: 1, reason: NO_FILE_REASON.MOODLE_PAGE_WITHOUT_FILE }
    )
  })

  it("fails when Moodle answers with another one of its pages", async () => {
    await expectNoDownload(
      fileResource(),
      {
        [fileResource().href]: {
          url: `${MOODLE}/admin/tool/policy/index.php`,
          body: htmlPage(`<h2>Please agree to the site policy</h2>`),
        },
      },
      { errors: 1, reason: NO_FILE_REASON.OTHER_MOODLE_PAGE }
    )
  })

  it("fails when Moodle answers with an error status", async () => {
    await expectNoDownload(
      fileResource(),
      {
        [fileResource().href]: { status: 404, body: htmlPage(`<p>File not found</p>`) },
      },
      { errors: 1, reason: "HTTP 404" }
    )
  })

  it("does not follow a link to another website on a Moodle file page", async () => {
    await expectNoDownload(
      fileResource(),
      {
        [fileResource().href]: {
          body: htmlPage(`
            <p>See also <a href="https://www.example.org/background">the background article</a>.</p>
            <a href="#maincontent">Skip</a>
          `),
        },
      },
      { errors: 1, reason: NO_FILE_REASON.MOODLE_PAGE_WITHOUT_FILE }
    )
  })
})

describe("A link activity", () => {
  it("is skipped when it redirects to a web page", async () => {
    await expectNoDownload(
      WEBSITE_LINK,
      {
        [WEBSITE_LINK.href]: {
          url: "https://videos.example.org/watch?v=abc123",
          body: "<html><body>Video</body></html>",
        },
      },
      { errors: 0 }
    )
  })

  it("is skipped when it redirects to another Moodle page", async () => {
    await expectNoDownload(
      WEBSITE_LINK,
      {
        [WEBSITE_LINK.href]: {
          url: `${MOODLE}/mod/forum/view.php?id=7`,
          body: htmlPage(`<h2>Forum</h2>`),
        },
      },
      { errors: 0 }
    )
  })

  it("fails when Moodle redirects to its login page", async () => {
    await expectNoDownload(
      urlResource(),
      {
        [urlResource().href]: { url: `${MOODLE}/login/index.php`, body: htmlPage("") },
      },
      { errors: 1, reason: NO_FILE_REASON.LOGIN_PAGE }
    )
  })

  const linkPage = (href: string) =>
    htmlPage(`
      <p>Further reading on <a href="https://www.example.org/about">this website</a></p>
      <div class="urlworkaround">
        Click <a href="${href}">${href}</a> link to open resource.
      </div>
    `)

  it("is skipped when the link on its Moodle page leads to a web page", async () => {
    const target = "https://www.example.org/article"
    await expectNoDownload(
      WEBSITE_LINK,
      {
        [WEBSITE_LINK.href]: { body: linkPage(target) },
        [target]: { body: "<html><body>Article</body></html>" },
      },
      { errors: 0 }
    )
  })

  it("is skipped when its Moodle page embeds a website", async () => {
    await expectNoDownload(
      WEBSITE_LINK,
      {
        [WEBSITE_LINK.href]: {
          body: htmlPage(`<iframe src="https://www.example.org/embedded"></iframe>`),
        },
      },
      { errors: 0 }
    )
  })

  it("downloads the file that the link on its Moodle page leads to", async () => {
    const target = "https://files.example.org/papers/paper-1.pdf"
    await expectDownload(
      urlResource(),
      {
        [urlResource().href]: { body: linkPage(target) },
        [target]: { contentType: "application/pdf" },
      },
      { url: target, fileName: "Reading.pdf" }
    )
  })
})

describe("Finding the file behind a Moodle file page", () => {
  it("makes a relative file link absolute", async () => {
    await expectDownload(
      fileResource(),
      {
        [fileResource().href]: {
          body: htmlPage(
            `<object data="/pluginfile.php/21/mod_resource/content/1/handout.pdf"></object>`
          ),
        },
      },
      { url: FILE_URL, fileName: "Lecture notes.pdf" }
    )
  })

  it("takes the first file link when several links share a line", async () => {
    await expectDownload(
      fileResource(),
      {
        [fileResource().href]: {
          body: htmlPage(
            `<p><a href="${MOODLE}/mod/page/view.php?id=3">Intro</a> <a href="${FILE_URL}">handout.pdf</a> <a href="${MOODLE}/pluginfile.php/21/mod_resource/content/1/other.docx">other</a></p>`
          ),
        },
      },
      { url: FILE_URL, fileName: "Lecture notes.pdf" }
    )
  })

  const DESCRIPTION_WITH_IMAGE = `<div class="activity-description" id="intro">
    <p>See <img src="${MOODLE}/pluginfile.php/21/mod_resource/intro/diagram.png" alt=""></p>
  </div>`

  it("saves the file of the activity and not an image in the description above it", async () => {
    await expectDownload(
      fileResource(),
      {
        [`${MOODLE}/mod/resource/view.php?id=21`]: {
          body: htmlPage(`${DESCRIPTION_WITH_IMAGE}
            <iframe id="resourceobject" src="${FILE_URL}?embed=1"></iframe>`),
        },
      },
      { url: `${FILE_URL}?embed=1`, fileName: "Lecture notes.pdf" }
    )
  })

  it("saves the file of the activity when Moodle sends the paths of files as a parameter", async () => {
    const fileURL = `${MOODLE}/pluginfile.php?file=%2F21%2Fmod_resource%2Fcontent%2F1%2Fnotes.pdf`
    const image = `${MOODLE}/pluginfile.php?file=%2F21%2Fmod_resource%2Fintro%2Fdiagram.png`
    mockFetch({
      [`${MOODLE}/mod/resource/view.php?id=21`]: {
        body: htmlPage(`<img src="${image}" alt=""><iframe src="${fileURL}"></iframe>`),
      },
    })

    startDownload([fileResource()])

    await waitForDownloads(1)
    expect(downloadedURLs()).toEqual([fileURL])
    expect(downloadedFileNames()[0]).toContain("Lecture notes.pdf")
  })

  it("follows the link of a link activity and not a video in the description", async () => {
    const target = "https://files.example.org/paper.pdf"
    const video = `${MOODLE}/pluginfile.php/31/mod_url/intro/trailer.mp4`
    await expectDownload(
      urlResource(),
      {
        [`${MOODLE}/mod/url/view.php?id=31`]: {
          body: htmlPage(`<video><source src="${video}" type="video/mp4"></video>
            <div class="urlworkaround"><a href="${target}">${target}</a></div>`),
        },
        [target]: { contentType: "application/pdf" },
      },
      { url: target, fileName: "Reading.pdf" }
    )
  })

  it("follows the link of a link activity and not an image in the description", async () => {
    const target = "https://files.example.org/paper.pdf"
    await expectDownload(
      urlResource(),
      {
        [`${MOODLE}/mod/url/view.php?id=31`]: {
          body: htmlPage(`${DESCRIPTION_WITH_IMAGE.replace("mod_resource", "mod_url")}
            <div class="urlworkaround"><a href="${target}">${target}</a></div>`),
        },
        [target]: { contentType: "application/pdf" },
      },
      { url: target, fileName: "Reading.pdf" }
    )
  })

  it("keeps the query string of a file link", async () => {
    await expectDownload(
      fileResource(),
      {
        [fileResource().href]: {
          body: htmlPage(`<a href="${FILE_URL}?forcedownload=1&amp;rev=2">handout.pdf</a>`),
        },
      },
      { url: `${FILE_URL}?forcedownload=1&rev=2`, fileName: "Lecture notes.pdf" }
    )
  })

  it("downloads an embedded video from another host", async () => {
    await expectDownload(
      fileResource(),
      {
        [fileResource().href]: {
          body: htmlPage(
            `<video controls><source src="//media.example.org/clips/clip-1.mp4" type="video/mp4" /></video>`
          ),
        },
      },
      { url: "https://media.example.org/clips/clip-1.mp4", fileName: "Lecture notes.mp4" }
    )
  })

  it("ignores a media element without a source address", async () => {
    await expectNoDownload(
      fileResource(),
      {
        [fileResource().href]: {
          body: htmlPage(`<audio controls><source src="" /></audio>`),
        },
      },
      { errors: 1, reason: NO_FILE_REASON.MOODLE_PAGE_WITHOUT_FILE }
    )
  })
})

describe("A file request that is answered with a file", () => {
  it("downloads an HTML file that Moodle stores as a file", async () => {
    const pageURL = `${MOODLE}/pluginfile.php/21/mod_resource/content/1/notes.html`
    await expectDownload(
      fileResource(),
      { [fileResource().href]: { url: pageURL, contentType: "text/html; charset=utf-8" } },
      { url: pageURL, fileName: "Lecture notes.html" }
    )
  })

  const storageURL = "https://storage.example.net/objects/0a1b2c3d4e5f?signature=xyz"

  it("takes the file type from the response when the file is stored elsewhere", async () => {
    await expectDownload(
      fileResource(),
      {
        [fileResource().href]: {
          url: storageURL,
          contentType: "application/pdf",
          contentDisposition: `inline; filename="handout 01.pdf"`,
        },
      },
      { url: storageURL, fileName: "Lecture notes.pdf" }
    )
  })

  it("takes the file name from the response when Moodle names are switched off", async () => {
    await expectDownload(
      fileResource(),
      {
        [fileResource().href]: {
          url: storageURL,
          contentType: "application/pdf",
          contentDisposition: `attachment; filename="fallback.pdf"; filename*=UTF-8''%C3%9Cbung%2001.pdf`,
        },
      },
      { url: storageURL, fileName: "Übung 01.pdf" },
      { useMoodleFileName: false }
    )
  })

  it("keeps naming a Moodle file after its URL", async () => {
    await expectDownload(
      fileResource(),
      {
        [fileResource().href]: {
          url: FILE_URL,
          contentType: "application/pdf",
          contentDisposition: `inline; filename="something else.txt"`,
        },
      },
      { url: FILE_URL, fileName: "handout.pdf" },
      { useMoodleFileName: false }
    )
  })
})

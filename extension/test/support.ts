import { expect, vi } from "vitest"

import { Downloader, type DownloadEndListener } from "../src/background-scripts/downloader"
import defaultExtensionOptions from "../src/shared/defaultExtensionOptions"
import { COMMANDS } from "../src/shared/constants"
import type {
  DownloadMessage,
  DownloadProgressMessage,
  ExtensionOptions,
  FileResource,
  FolderResource,
  Resource,
} from "../src/types"

export const MOODLE = "https://moodle.example.edu"
export const COURSE_LINK = `${MOODLE}/course/view.php?id=1`

const baseResource = {
  section: "Oscillations",
  isNew: false,
  isUpdated: false,
  resourceIndex: 1,
  sectionIndex: 4,
}

export function pluginFile(overrides: Partial<FileResource> = {}): FileResource {
  return {
    ...baseResource,
    href: `${MOODLE}/pluginfile.php/11/mod_resource/content/1/lecture.pdf`,
    name: "lecture.pdf",
    type: "pluginfile",
    ...overrides,
  }
}

export function fileResource(overrides: Partial<FileResource> = {}): FileResource {
  return {
    ...baseResource,
    href: `${MOODLE}/mod/resource/view.php?id=21`,
    name: "Lecture notes",
    type: "file",
    ...overrides,
  }
}

export function urlResource(overrides: Partial<FileResource> = {}): FileResource {
  return {
    ...baseResource,
    href: `${MOODLE}/mod/url/view.php?id=31`,
    name: "Reading",
    type: "url",
    ...overrides,
  }
}

export function folderResource(overrides: Partial<FolderResource> = {}): FolderResource {
  return {
    ...baseResource,
    href: `${MOODLE}/mod/folder/view.php?id=41`,
    name: "Exercises",
    type: "folder",
    isInline: false,
    ...overrides,
  }
}

export interface FakeResponse {
  url?: string
  status?: number
  contentType?: string | null
  lastModified?: string
  contentDisposition?: string
  body?: string
}

type Route = FakeResponse | Error | (() => FakeResponse | Promise<FakeResponse>)

export function htmlPage(mainRegion: string, head = ""): string {
  return `<!DOCTYPE html><html><head><title>Page</title>${head}</head><body>
    <div id="page"><div id="region-main">${mainRegion}</div></div>
  </body></html>`
}

/**
 * Sets the answers of the global fetch. Every request must be listed; the value describes the final
 * response after redirects (url defaults to the requested one).
 */
export function mockFetch(routes: Record<string, Route>) {
  const fetchMock = vi.mocked(fetch)
  fetchMock.mockImplementation((async (input: string) => {
    const route = routes[input]
    if (route === undefined) {
      throw new TypeError(`Unexpected request in test: ${input}`)
    }
    if (route instanceof Error) {
      throw route
    }

    const response = typeof route === "function" ? await route() : route
    const status = response.status ?? 200
    const headers = new Headers()
    if (response.contentType !== null) {
      headers.set("content-type", response.contentType ?? "text/html; charset=utf-8")
    }
    if (response.lastModified) {
      headers.set("last-modified", response.lastModified)
    }
    if (response.contentDisposition) {
      headers.set("content-disposition", response.contentDisposition)
    }

    return {
      url: response.url ?? input,
      ok: status >= 200 && status < 300,
      status,
      headers,
      body: { cancel: vi.fn().mockResolvedValue(undefined) },
      text: async () => response.body ?? "",
    }
  }) as unknown as typeof fetch)
  return fetchMock
}

export function startDownload(
  resources: Resource[],
  options: Partial<ExtensionOptions> = {},
  course: { name?: string; shortcut?: string } = {},
  onEnd?: DownloadEndListener
): Downloader {
  return new Downloader(
    "download-id",
    COURSE_LINK,
    course.name ?? "Physics",
    course.shortcut ?? "PHY",
    resources,
    { ...defaultExtensionOptions, ...options },
    {},
    onEnd
  )
}

/** Starts a download and collects the resources it reports as saved when it ends. */
export function startDownloadAndWatchEnd(
  resources: Resource[],
  options: Partial<ExtensionOptions> = {}
) {
  const onEnd = vi.fn<DownloadEndListener>(async () => {})
  const downloader = startDownload(resources, options, {}, onEnd)
  return {
    downloader,
    onEnd,
    savedHrefs(): string[] | undefined {
      return onEnd.mock.calls[0]?.[0].map((resource) => resource.href)
    },
  }
}

// Registered once when the downloader module is loaded, before recorded calls are cleared
export const onDownloadChanged = vi.mocked(chrome.downloads.onChanged.addListener).mock.calls[0][0]
export const onMessage = vi.mocked(chrome.runtime.onMessage.addListener).mock
  .calls[0][0] as unknown as (message: unknown) => Promise<void>

type DownloadMessageOverrides = Pick<DownloadMessage, "id"> &
  Partial<Pick<DownloadMessage, "courseLink" | "diagnostics">>

export async function sendDownloadMessage(
  resources: Resource[],
  overrides: DownloadMessageOverrides
) {
  await onMessage({
    command: COMMANDS.DOWNLOAD,
    courseLink: COURSE_LINK,
    courseName: "Physics",
    courseShortcut: "PHY",
    resources,
    options: defaultExtensionOptions,
    ...overrides,
  } satisfies DownloadMessage)
}

export const chromeDownloadMock = vi.mocked(chrome.downloads.download)

/** The file names handed to the browser, in call order. */
export function downloadedFileNames(): (string | undefined)[] {
  return chromeDownloadMock.mock.calls.map(([options]) => options.filename)
}

export function downloadedURLs(): string[] {
  return chromeDownloadMock.mock.calls.map(([options]) => options.url)
}

export function lastProgress(): DownloadProgressMessage | undefined {
  const messages = vi
    .mocked(chrome.runtime.sendMessage)
    .mock.calls.map(([message]) => message as unknown as DownloadProgressMessage)
    .filter((message) => message.command === COMMANDS.DOWNLOAD_PROGRESS)
  return messages[messages.length - 1]
}

export async function waitForDownloads(n: number) {
  await vi.waitFor(() => {
    expect(chromeDownloadMock).toHaveBeenCalledTimes(n)
  })
}

export async function expectFileNames(
  resources: Resource[],
  options: Partial<ExtensionOptions>,
  expected: string[],
  course: { name?: string; shortcut?: string } = {}
) {
  startDownload(resources, options, course)
  await waitForDownloads(expected.length)
  expect(downloadedFileNames()).toEqual(expected)
}

export { settle } from "./settle"

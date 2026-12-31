import { expect, vi } from "vitest"

import { Downloader } from "../src/background-scripts/downloader"
import type { DownloadObserver } from "../src/background-scripts/downloadObserver"
import defaultExtensionOptions from "../src/shared/defaultExtensionOptions"
import { COMMANDS } from "../src/shared/constants"
import type {
  DownloadMessage,
  DownloadProgressMessage,
  ExtensionOptions,
  Resource,
} from "../src/types"

import { COURSE_LINK } from "./moodleFakes"

export * from "./moodleFakes"

export function startDownload(
  resources: Resource[],
  options: Partial<ExtensionOptions> = {},
  course: { name?: string; shortcut?: string } = {},
  observer?: DownloadObserver
): Downloader {
  return new Downloader(
    "download-id",
    COURSE_LINK,
    course.name ?? "Physics",
    course.shortcut ?? "PHY",
    resources,
    { ...defaultExtensionOptions, ...options },
    {},
    observer
  )
}

export function createDownloadObserver() {
  return {
    onStart: vi.fn(),
    onRevisionFound: vi.fn(),
    onResourceSaved: vi.fn<DownloadObserver["onResourceSaved"]>(),
    onEnd: vi.fn<DownloadObserver["onEnd"]>(async () => {}),
  } satisfies DownloadObserver
}

/** Starts a download and collects the resources that it reports as saved. */
export function startObservedDownload(
  resources: Resource[],
  options: Partial<ExtensionOptions> = {}
) {
  const observer = createDownloadObserver()
  const downloader = startDownload(resources, options, {}, observer)
  return {
    downloader,
    observer,
    savedHrefs(): string[] {
      return observer.onResourceSaved.mock.calls.map(([resource]) => resource.href)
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

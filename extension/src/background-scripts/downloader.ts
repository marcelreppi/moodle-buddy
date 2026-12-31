import { DOWNLOAD_FAILURE, DownloadFailure, DownloadFailureReason } from "@shared/downloadFailure"
import { getInterruptionFailureReason, getRequestFailureReason } from "./downloadFailure"
import pLimit, { LimitFunction } from "p-limit"
import { parseHTML } from "linkedom"

import {
  CancelDownloadMessage,
  DownloadMessage,
  MoodleDiagnostics,
  DownloadProgressMessage,
  Message,
  ExtensionOptions,
  ExtensionStorage,
  FileResource,
  FolderResource,
  Resource,
  VideoServiceResource,
} from "types"
import { browserName } from "detect-browser"

import {
  MAIN_REGION_SELECTOR,
  UNKNOWN_COURSE_NAME,
  UNKNOWN_COURSE_SHORTCUT,
  UNKNOWN_SECTION_NAME,
  parseFileNameFromPluginFileURL,
  getDownloadButton,
  getDownloadIdTag,
  getQuerySelector,
} from "@shared/parser"
import { getURLRegex, getMoodleBaseURL } from "@shared/regexHelpers"
import {
  getFileTypeFromURL,
  parseFileNameFromContentDisposition,
  sanitizeFileName,
  sanitizeLongFileName,
  padNumber,
} from "./helpers"
import {
  FOLDER_SEPARATOR_PLACEHOLDER,
  FileNameRules,
  sanitizeFilePath,
  toPlainFilePath,
} from "./fileNames"
import { keepAliveDuringDownloads } from "./keepAlive"
import { DownloadObserver, NO_DOWNLOAD_OBSERVER } from "./downloadObserver"
import { createSeenMarker } from "./seenAfterDownload"
import { sendLog, sendDownloadData } from "./tracker"
import logger from "@shared/logger"
import { isLoginPage } from "@shared/loginPage"
import { getOrigin, parseURL } from "@shared/url"
import { COMMANDS } from "@shared/constants"
import { parseSubfoldersFromFolderFileURL } from "@shared/folderPage"

const downloaders: Record<string, Downloader> = {}
// Requested downloads that are not registered yet, because their options are still being read
const startingDownloads = new Map<string, { courseLink: string; isCancelled: boolean }>()
// Cancelled downloads whose running files the browser has not reported as stopped yet. They
// make room for a new download of the same course at once.
const cancelledDownloaders = new Set<Downloader>()

const pluginFileURLRegex = /\/pluginfile\.php(\/|\?|$)/i
// The archive of a folder is also a file that Moodle builds and sends itself
const folderArchiveURLRegex = /\/mod\/folder\/download_folder\.php(\?|$)/i
// Files in the description of an activity, which Moodle shows above the file of the activity
const descriptionFilePathRegex = /\/pluginfile\.php(\?file=)?\/\d+\/mod_[a-z]+\/intro\//i
const webPageTypeRegex = /^\s*(text\/html|application\/xhtml\+xml)/i
const webPageExtensionRegex = /\.x?html?$/i
const folderPagePathRegex = /\/mod\/folder\/view\.php$/i

// Why a request for a file did not lead to the file. The names are part of the error logs.
export const NO_FILE_REASON = {
  LOGIN_PAGE: "LOGIN_PAGE",
  OTHER_MOODLE_PAGE: "OTHER_MOODLE_PAGE",
  EXTERNAL_PAGE: "EXTERNAL_PAGE",
  // A web page of which the browser does not tell the address
  UNKNOWN_WEB_PAGE: "UNKNOWN_WEB_PAGE",
  // A web page that the browser got when it asked for the file of a link
  LINKED_WEB_PAGE: "LINKED_WEB_PAGE",
  MOODLE_PAGE_WITHOUT_FILE: "MOODLE_PAGE_WITHOUT_FILE",
} as const
export type NoFileReason = (typeof NO_FILE_REASON)[keyof typeof NO_FILE_REASON]

// What the browser tells about one of its downloads. Firefox has no finalUrl.
type DownloadDetails = Partial<
  Pick<chrome.downloads.DownloadItem, "mime" | "finalUrl" | "fileSize">
>

function isWebPageType(contentType: string | null | undefined): boolean {
  return webPageTypeRegex.test(contentType ?? "")
}

// Some Moodle sites send the path of a file as an encoded parameter: pluginfile.php?file=%2F21%2F
function isDescriptionFileURL(url: string): boolean {
  return descriptionFilePathRegex.test(url.replace(/%2F/gi, "/"))
}

function hasWebPageExtension(url: string): boolean {
  const [address] = url.split(/[?#]/)
  return webPageExtensionRegex.test(address)
}

function isMoodleFileURL(url: string): boolean {
  return pluginFileURLRegex.test(url) || folderArchiveURLRegex.test(url)
}

// Names the web page on which a request to Moodle ended
function getWebPageKind(url: string, moodleURL: string): NoFileReason {
  if (isLoginPage(url, moodleURL)) return NO_FILE_REASON.LOGIN_PAGE
  if (getOrigin(url) === getOrigin(moodleURL)) return NO_FILE_REASON.OTHER_MOODLE_PAGE
  return NO_FILE_REASON.EXTERNAL_PAGE
}

/**
 * Tells why a finished download is not the file that was asked for, or undefined if it is.
 *
 * Moodle answers a request for a file that it does not grant (the session has ended, the file
 * was hidden in the meantime) with a redirect to one of its pages. The browser follows the
 * redirect and saves that page under the name of the file.
 */
export function getWrongContentReason(
  requestedUrl: string,
  download: DownloadDetails
): NoFileReason | undefined {
  if (!isWebPageType(download.mime)) return undefined
  // Only files that Moodle stores are judged, because only their address says what they are
  if (!isMoodleFileURL(requestedUrl)) return undefined

  const { finalUrl } = download
  if (!finalUrl) {
    // Firefox does not tell where the content came from in the end. A web page can then only
    // be told from a file when the file was not asked for as a web page.
    if (hasWebPageExtension(requestedUrl)) return undefined
    return NO_FILE_REASON.UNKNOWN_WEB_PAGE
  }

  // A web page that Moodle stores as a file is still sent from a file address
  if (isMoodleFileURL(finalUrl)) return undefined

  return getWebPageKind(finalUrl, requestedUrl)
}

/**
 * A link to another site can answer the request for its headers like a file and the request of
 * the browser with a web page, e.g. the sign-in page of the site that has the file. A web page
 * that Moodle stores as a file is the file.
 */
function getLinkedWebPageReason(
  { url, resource }: RunningDownload,
  download: DownloadDetails
): NoFileReason | undefined {
  const isWebPageInsteadOfFile =
    isLinkToFile(resource) && !isMoodleFileURL(url) && isWebPageType(download.mime)
  return isWebPageInsteadOfFile ? NO_FILE_REASON.LINKED_WEB_PAGE : undefined
}

interface RunningDownload {
  url: string
  name: string
  // The resource of the download message that the file belongs to
  resource: Resource
}

const NO_OPEN_FILES = 0

function isLinkToFile(resource: Resource): boolean {
  return resource.type === "url" && resource.linksToFile !== false
}

function isLinkToWebsite(resource: Resource): boolean {
  return resource.type === "url" && !isLinkToFile(resource)
}

const HTTP_REASON_PREFIX = "HTTP "
const HTTP_STATUS = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  GONE: 410,
} as const
const NOT_FOUND_STATUSES: number[] = [HTTP_STATUS.NOT_FOUND, HTTP_STATUS.GONE]
const ACCESS_DENIED_STATUSES: number[] = [HTTP_STATUS.UNAUTHORIZED, HTTP_STATUS.FORBIDDEN]

function getHttpFailureReason(status: number): DownloadFailureReason {
  if (NOT_FOUND_STATUSES.includes(status)) {
    return DOWNLOAD_FAILURE.NOT_FOUND
  }
  if (ACCESS_DENIED_STATUSES.includes(status)) {
    return DOWNLOAD_FAILURE.ACCESS_DENIED
  }
  return DOWNLOAD_FAILURE.SERVER
}

// A file or folder of Moodle only leads to a page of another website when the student has to log
// in there (single sign-on)
const LOGIN_REASONS: NoFileReason[] = [NO_FILE_REASON.LOGIN_PAGE, NO_FILE_REASON.EXTERNAL_PAGE]

function getResolutionFailureReason(reason: NoFileReason): DownloadFailureReason {
  if (LOGIN_REASONS.includes(reason)) {
    return DOWNLOAD_FAILURE.LOGIN_REQUIRED
  }

  return DOWNLOAD_FAILURE.WEB_PAGE
}

function getDisplayName(fileName: string, resource: Resource): string {
  const nameWithoutFolders = fileName.split(FOLDER_SEPARATOR_PLACEHOLDER).pop()
  return nameWithoutFolders || resource.name
}

const LAST_MODIFIED_HEADER = "last-modified"
const START_RETRY_INTERVAL_MS = 1000
const SECTION_INDEX_WIDTH = 2
const RELOAD_UPDATED_FILE: RequestInit = { cache: "reload" }

function isValidFileDate(value: string | null | undefined): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value))
}

interface ResolvedFile {
  lastModified?: string
  url: string
  fileName: string
}

// A file request did not lead to a file
class UnresolvedFileError extends Error {
  readonly failureReason: DownloadFailureReason

  constructor(failureReason: DownloadFailureReason, description: string) {
    super(`Could not resolve file: ${description}`)
    this.failureReason = failureReason
  }
}

function createNoFileError(reason: NoFileReason): UnresolvedFileError {
  return new UnresolvedFileError(getResolutionFailureReason(reason), reason)
}

function createHttpStatusError(status: number): UnresolvedFileError {
  return new UnresolvedFileError(getHttpFailureReason(status), `${HTTP_REASON_PREFIX}${status}`)
}

// The browsers do not accept the same file names
function getFileNameRules(): FileNameRules {
  const userAgent = navigator.userAgent
  return {
    browser: browserName(userAgent) === "firefox" ? "firefox" : "chrome",
    isWindows: /Windows/i.test(userAgent),
  }
}

function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

// Errors of the download API that are caused by the file path
function isFileNameError(err: unknown): boolean {
  const message = getErrorMessage(err)
  // "Invalid filename" in Chrome, "filename must not ..." in Firefox.
  // Firefox reports a path that cannot be created as an unexpected error.
  return /filename/i.test(message) || message === "An unexpected error occurred"
}

function getFileNameInFolders(folderNames: string[], fileName: string): string {
  const cleanFolderNames = folderNames
    .map((folderName) => sanitizeFileName(folderName))
    .filter((cleanFolderName) => cleanFolderName !== "")
  if (cleanFolderNames.length === 0) {
    return fileName
  }

  return [...cleanFolderNames, fileName].join(FOLDER_SEPARATOR_PLACEHOLDER)
}

// The HTML parser returns attribute values as they are written in the page
function toAbsoluteURL(value: string | null | undefined, baseURL: string): string | undefined {
  if (!value || value.trim() === "" || value.trim().startsWith("#")) return undefined

  try {
    const url = new URL(value.trim(), baseURL)
    return ["http:", "https:"].includes(url.protocol) ? url.href : undefined
  } catch (err) {
    return undefined
  }
}

export class Downloader {
  id: string
  courseLink: string
  courseName: string
  courseShortcut: string
  resources: Resource[]
  options: ExtensionOptions

  private hasEnded: boolean
  private isCancelled: boolean
  private fileCount: number
  private byteCount: number
  private addCount: number
  private removeCount: number
  private errorCount: number
  private interruptCount: number
  private interruptReasons: Record<string, number>
  // The running downloads of the browser, each with the address it was started with
  private inProgress: Map<number, RunningDownload>
  private finished: number[]
  // Moodle answered a request for a file with its login page
  private loginRequired: boolean
  // The files of each resource that are not saved yet. A failed or cancelled file stays open.
  private openFilesByResource: Map<Resource, number>
  // The date of the revision that is saved, where Moodle told it when the file was requested
  private savedLastModifiedByResource: Map<Resource, string>

  private prepLimit: LimitFunction
  private downloadLimit: LimitFunction

  constructor(
    id: string,
    courseLink: string,
    courseName: string,
    courseShortcut: string,
    resources: Resource[],
    options: ExtensionOptions,
    private readonly diagnostics: MoodleDiagnostics = {},
    private readonly observer: DownloadObserver = NO_DOWNLOAD_OBSERVER
  ) {
    this.id = id
    this.courseLink = courseLink
    this.courseName = courseName
    this.courseShortcut = courseShortcut
    this.resources = resources
    this.options = options

    this.hasEnded = false
    this.isCancelled = false
    this.fileCount = 0
    this.byteCount = 0
    this.addCount = 0
    this.removeCount = 0
    this.errorCount = 0
    this.interruptCount = 0
    this.interruptReasons = {}
    this.inProgress = new Map()
    this.finished = []
    this.loginRequired = false
    this.openFilesByResource = new Map()
    this.savedLastModifiedByResource = new Map()

    this.prepLimit = pLimit(this.options.maxConcurrentDownloads)
    this.downloadLimit = pLimit(this.options.maxConcurrentDownloads)

    this.start()
  }

  async cancel() {
    this.isCancelled = true

    for (const id of this.inProgress.keys()) {
      await this.cancelBrowserDownload(id)
    }

    // Everything that was neither started nor counted yet will not be downloaded anymore
    const remainingFiles =
      this.addCount -
      this.removeCount -
      this.errorCount -
      this.interruptCount -
      this.finished.length -
      this.inProgress.size

    this.removeFiles(remainingFiles)
  }

  private async cancelBrowserDownload(id: number) {
    try {
      await chrome.downloads.cancel(id)
    } catch (err) {
      // Firefox refuses to cancel a download that has just been completed
      logger.debug(err)
    }
  }

  isDownloading(id: number): boolean {
    return this.inProgress.has(id)
  }

  isDone() {
    return this.finished.length === this.fileCount
  }

  async onCompleted(id: number) {
    const file = this.inProgress.get(id)
    // Not a download of this downloader
    if (!file) return

    const details = await this.getDownloadDetails(id)
    // Not earlier, or cancelling in the meantime would write the file off as never started
    this.inProgress.delete(id)
    const wrongContent =
      getWrongContentReason(file.url, details) ?? getLinkedWebPageReason(file, details)
    if (wrongContent !== undefined) {
      await this.onWrongContent(id, file, wrongContent)
      return
    }

    this.byteCount += details.fileSize ?? 0
    this.finished.push(id)
    this.closeFile(file.resource)

    await this.onUpdate()
  }

  // Without the details a download counts as the file that was asked for
  private async getDownloadDetails(id: number): Promise<DownloadDetails> {
    try {
      const [downloadItem] = await chrome.downloads.search({ id })
      return downloadItem ?? {}
    } catch (err) {
      logger.error(err)
      return {}
    }
  }

  // The browser saved a web page under the name of a file: nothing is kept, and the file counts
  // as failed. This also holds for a download that finished while the others were cancelled.
  private async onWrongContent(id: number, file: RunningDownload, reason: NoFileReason) {
    await this.discard(id)
    const errorMessage = `Got a web page instead of the file: ${reason}`
    logger.error(errorMessage)
    sendLog({ ...this.diagnostics, errorMessage, url: file.url })
    await this.onError({ name: file.name, reason: getResolutionFailureReason(reason) })
  }

  // Deletes what the browser saved for a download and takes it out of the download list
  private async discard(id: number) {
    try {
      await chrome.downloads.removeFile(id)
    } catch (err) {
      logger.error(err)
    }
    try {
      await chrome.downloads.erase({ id })
    } catch (err) {
      logger.error(err)
    }
  }

  async onInterrupted(id: number, error?: string) {
    const file = this.inProgress.get(id)
    if (!file) return
    // Only the reason codes of the browsers (e.g. NETWORK_FAILED) are counted, never free text
    const reason = error !== undefined && /^[A-Z_]{1,40}$/.test(error) ? error : "UNKNOWN"
    this.interruptReasons[reason] = (this.interruptReasons[reason] ?? 0) + 1
    this.interruptCount++
    this.fileCount--
    this.inProgress.delete(id)

    if (this.isCancelled) {
      await this.onUpdate()
      return
    }
    await this.onUpdate({ name: file.name, reason: getInterruptionFailureReason(reason) })
  }

  private async onError(failure: DownloadFailure) {
    if (failure.reason === DOWNLOAD_FAILURE.LOGIN_REQUIRED) {
      this.loginRequired = true
    }
    this.errorCount++
    this.fileCount--
    await this.onUpdate(failure)
  }

  // Counts a file as failed. A file that is neither saved nor counted keeps the download from
  // ever finishing, so everything that can go wrong for a file has to end up here.
  private async onFailure(err: unknown, url: string, name: string, fileName?: string) {
    logger.error(err)

    // A cancelled download has already written off all of its remaining files
    if (this.isCancelled) return

    sendLog({ ...this.diagnostics, errorMessage: getErrorMessage(err), url, fileName })
    await this.onError({ name, reason: this.getFailureReason(err, fileName) })
  }

  private getFailureReason(err: unknown, fileName?: string): DownloadFailureReason {
    if (err instanceof UnresolvedFileError) {
      return err.failureReason
    }

    const hasFileName = fileName !== undefined && fileName !== ""
    const isRejectedFileName = hasFileName && isFileNameError(err)
    if (isRejectedFileName) {
      return DOWNLOAD_FAILURE.SAVE_FAILED
    }

    return getRequestFailureReason(getErrorMessage(err))
  }

  private async start() {
    this.observer.onStart()
    for (const r of this.resources) {
      this.openFilesByResource.set(r, 1)
    }
    this.addFiles(this.resources.length)

    for (const r of this.resources) {
      this.prepLimit(() => this.prepare(r))
    }
  }

  private addOpenFiles(resource: Resource, n: number) {
    const openFiles = (this.openFilesByResource.get(resource) ?? NO_OPEN_FILES) + n
    this.openFilesByResource.set(resource, openFiles)
    if (openFiles !== NO_OPEN_FILES) {
      return
    }

    const lastModified = this.savedLastModifiedByResource.get(resource) ?? resource.lastModified
    this.observer.onResourceSaved({ ...resource, lastModified })
  }

  private closeFile(resource: Resource) {
    this.addOpenFiles(resource, -1)
  }

  private async prepare(r: Resource) {
    // Cancelling has already removed all files that were not started
    if (this.isCancelled) return

    try {
      switch (r.type) {
        case "file":
        case "url":
          await this.downloadFile(r as FileResource)
          break
        case "pluginfile":
          await this.downloadPluginFile(r as FileResource)
          break
        case "folder":
          await this.downloadFolder(r as FolderResource)
          break
        case "videoservice":
          await this.downloadVideoServiceVideo(r as VideoServiceResource)
          break
        default:
          // Not a downloadable resource
          await this.skipFile(r)
          break
      }
    } catch (err) {
      await this.onFailure(err, r.href, r.name)
    }
  }

  private async addFiles(n: number) {
    this.addCount += n
    this.fileCount += n

    await this.onUpdate()
  }

  // Replaces one expected file (e.g. a folder) by the n files it turned out to consist of.
  // Done in one step, because removing the one file first can make the download look finished.
  private async replaceFile(resource: Resource, n: number) {
    this.removeCount += 1
    this.addCount += n
    this.fileCount += n - 1
    this.addOpenFiles(resource, n - 1)

    await this.onUpdate()
  }

  // There is nothing to save for the resource, which is not a failure
  private async skipFile(resource: Resource) {
    this.closeFile(resource)
    await this.removeFiles(1)
  }

  private async removeFiles(n: number) {
    this.removeCount += n
    this.fileCount -= n

    await this.onUpdate()
  }

  private async onDownloadStart(id: number, file: RunningDownload) {
    this.inProgress.set(id, file)

    await this.onUpdate()
  }

  private async onUpdate(failure?: DownloadFailure) {
    if (this.isDone() && !this.hasEnded) {
      this.hasEnded = true
      await this.storeStatistics()
      await this.reportEnd()
    }

    this.unregisterWhenDone()
    this.sendProgress(failure)
  }

  private async storeStatistics() {
    const fileCount = this.fileCount
    sendDownloadData({
      fileCount,
      byteCount: this.byteCount,
      errorCount: this.errorCount,
      interruptCount: this.interruptCount,
      addCount: this.addCount,
      removeCount: this.removeCount,
      interruptReasons: { ...this.interruptReasons },
    })
    try {
      const { totalDownloadedFiles } = (await chrome.storage.local.get(
        "totalDownloadedFiles"
      )) as ExtensionStorage
      await chrome.storage.local.set({
        totalDownloadedFiles: (totalDownloadedFiles ?? 0) + fileCount,
      } satisfies Partial<ExtensionStorage>)
    } catch (err) {
      // The popup must learn about the end of the download even if the statistics fail
      logger.error(err)
    }
  }

  private async reportEnd() {
    try {
      await this.observer.onEnd()
    } catch (err) {
      logger.error(err)
    }
  }

  // A download can end before the browser saves anything, e.g. when every link is missing.
  // It has to make room then too, or the same course cannot be downloaded again.
  private unregisterWhenDone() {
    if (!this.isDone()) {
      return
    }

    cancelledDownloaders.delete(this)
    const isStillRegistered = downloaders[this.id] === this
    if (isStillRegistered) {
      delete downloaders[this.id]
    }
  }

  private sendProgress(failure?: DownloadFailure) {
    // Files that the browser failed to save are failed files for the user.
    // Cancelling interrupts the running downloads on purpose.
    const errors = this.isCancelled ? this.errorCount : this.errorCount + this.interruptCount

    try {
      const sending: unknown = chrome.runtime.sendMessage({
        command: COMMANDS.DOWNLOAD_PROGRESS,
        id: this.id,
        courseLink: this.courseLink,
        courseName: this.courseName,
        completed: this.finished.length,
        total: this.fileCount,
        errors,
        isDone: this.isDone(),
        loginRequired: this.loginRequired,
        failure,
      } satisfies DownloadProgressMessage)

      // Nobody listens while the popup is closed
      if (sending instanceof Promise) {
        sending.catch(() => {})
      }
    } catch (err) {
      logger.debug(err)
    }
  }

  // The requested resource is the one of the download message. `resource` can be a copy of it
  // that carries what Moodle told about the file when it was requested.
  private async download(
    href: string,
    fileName: string,
    resource: FileResource | FolderResource,
    requestedResource: Resource = resource
  ) {
    if (this.isCancelled) return

    const name = getDisplayName(fileName, resource)
    let filePath: string
    try {
      filePath = this.buildFilePath(fileName, resource)
    } catch (err) {
      await this.onFailure(err, href, name, fileName)
      return
    }

    const startDownload = async () => {
      if (this.isCancelled) {
        return
      }

      if (this.inProgress.size < this.options.maxConcurrentDownloads) {
        try {
          const id = await this.startBrowserDownload(href, filePath)
          if (this.isCancelled) {
            // The browser waited for the answer of the server when the student cancelled
            await this.cancelBrowserDownload(id)
            return
          }
          logger.debug(`Started download with id ${id} ${filePath}`)
          await this.onDownloadStart(id, { url: href, name, resource: requestedResource })
        } catch (err) {
          await this.onFailure(err, href, name, filePath)
        }
      } else {
        setTimeout(() => {
          this.downloadLimit(startDownload)
        }, START_RETRY_INTERVAL_MS)
      }
    }

    this.downloadLimit(startDownload)
  }

  // Hands the download to the browser. A file path that the browser refuses is replaced once
  // by a plain version of it, so that the file is saved under a less exact name instead of not
  // at all.
  private async startBrowserDownload(url: string, filePath: string): Promise<number> {
    try {
      return await chrome.downloads.download({ url, filename: filePath })
    } catch (err) {
      const plainFilePath = toPlainFilePath(filePath)
      if (this.isCancelled || !isFileNameError(err) || plainFilePath === filePath) {
        throw err
      }

      // Report the refused path, so that the rule behind it can be added to the sanitizer
      logger.error(err)
      sendLog({ ...this.diagnostics, errorMessage: err.message, url, fileName: filePath })

      return await chrome.downloads.download({ url, filename: plainFilePath })
    }
  }

  private buildFilePath(fileName: string, resource: FileResource | FolderResource): string {
    const { lastModified, resourceIndex, section, sectionIndex } = resource

    // Remove illegal characters from possible filename parts
    const cleanCourseShortcut =
      sanitizeFileName(this.courseShortcut, "_") || UNKNOWN_COURSE_SHORTCUT
    const cleanCourseName = sanitizeFileName(this.courseName, "") || UNKNOWN_COURSE_NAME
    const cleanSectionName = sanitizeFileName(section) || UNKNOWN_SECTION_NAME
    // The placeholders for folders are replaced at the end
    const cleanFileName = sanitizeLongFileName(fileName)

    let filePath = cleanFileName

    if (
      this.options.detectFileUpdates &&
      this.options.prependLastModifiedToFileName &&
      isValidFileDate(lastModified)
    ) {
      const date = new Date(Date.parse(lastModified))
      const dateString = [
        date.getFullYear(),
        padNumber(date.getMonth() + 1, 2),
        padNumber(date.getDate(), 2),
      ].join("-")
      const timeString = [
        padNumber(date.getHours(), 2),
        padNumber(date.getMinutes(), 2),
        padNumber(date.getSeconds(), 2),
      ].join("-")
      filePath = `${dateString}_${timeString}_${filePath}`
    }

    if (this.options.prependFileIndexToFileName) {
      filePath = `${padNumber(resourceIndex, 3)}_${filePath}`
    }

    if (this.options.prependSectionToFileName) {
      filePath = `${cleanSectionName}_${filePath}`
    }

    if (this.options.prependSectionIndexToFileName) {
      filePath = `${padNumber(sectionIndex, SECTION_INDEX_WIDTH)}_${filePath}`
    }

    if (this.options.prependCourseNameToFileName) {
      filePath = `${cleanCourseName}_${filePath}`
    }

    if (this.options.prependCourseShortcutToFileName) {
      filePath = `${cleanCourseShortcut}_${filePath}`
    }

    switch (this.options.folderStructure) {
      case "CourseFile":
        filePath = `${cleanCourseName}/${filePath}`
        break
      case "CourseSectionFile":
        const sectionFolderName = this.options.prependSectionIndexToFolderName
          ? `${padNumber(sectionIndex, SECTION_INDEX_WIDTH)}_${cleanSectionName}`
          : cleanSectionName
        filePath = `${cleanCourseName}/${sectionFolderName}/${filePath}`
        break
      default:
        break
    }

    if (this.options.saveToMoodleFolder) {
      filePath = `Moodle/${filePath}`
    }

    // Repair what the browser would reject. An accepted path stays as it is.
    return sanitizeFilePath(filePath, getFileNameRules())
  }

  private async downloadPluginFile(resource: FileResource) {
    if (this.isCancelled) return

    const { href, name, partOfFolder = "", subfolders = [] } = resource
    await this.download(href, getFileNameInFolders([partOfFolder, ...subfolders], name), resource)
  }

  private async downloadFile(resource: FileResource) {
    if (this.isCancelled) return

    const file = await this.resolveFile(resource)
    if (this.isCancelled) return

    if (file === undefined) {
      // A link to a web page and not a file
      await this.skipFile(resource)
      return
    }

    let fileName = file.fileName
    const fileParts = fileName.split(".")
    let fileType = fileParts.pop()
    while (fileType === "") {
      fileType = fileParts.pop()
      if (fileParts.length === 0) {
        break
      }
    }

    const { useMoodleFileName } = this.options
    if (useMoodleFileName && resource.name !== "" && fileType !== "") {
      fileName = `${sanitizeFileName(resource.name)}.${fileType}`
    }

    const lastModified = file.lastModified ?? resource.lastModified
    if (file.lastModified !== undefined) {
      this.observer.onRevisionFound(resource, file.lastModified)
      this.savedLastModifiedByResource.set(resource, file.lastModified)
    }
    await this.download(file.url, fileName, { ...resource, lastModified }, resource)
  }

  // Requests the Moodle page of a file or link activity and finds out what to download.
  // Returns undefined when the activity is a link to a web page.
  // Throws when no file can be found, so that a web page is never saved in place of a file.
  private async resolveFile(resource: FileResource): Promise<ResolvedFile | undefined> {
    const requestOptions = resource.isUpdated ? RELOAD_UPDATED_FILE : undefined
    const res = await fetch(resource.href, requestOptions)
    const url = res.url || resource.href

    const isMoodleFilePage = url.match(getURLRegex("file")) || url.match(getURLRegex("url"))
    if (!isMoodleFilePage) {
      // Usually Moodle redirects directly to the file
      return this.getFileFromResponse(res, url, resource)
    }

    if (!res.ok) {
      throw createHttpStatusError(res.status)
    }

    // Sometimes (e.g. for images) Moodle returns HTML with the file embedded
    const link = this.findFileOnPage(await res.text(), url, resource)
    if (link === undefined) {
      if (isLinkToWebsite(resource)) {
        return undefined
      }
      throw createNoFileError(NO_FILE_REASON.MOODLE_PAGE_WITHOUT_FILE)
    }

    if (!link.isLinkTarget) {
      return { url: link.url, fileName: parseFileNameFromPluginFileURL(link.url) }
    }

    // The target of a link activity can be a file or a web page
    const linkRes = await fetch(link.url, requestOptions)
    return this.getFileFromResponse(linkRes, linkRes.url || link.url, resource)
  }

  private getFileFromResponse(
    res: Response,
    url: string,
    resource: FileResource
  ): ResolvedFile | undefined {
    // Only the headers are needed, the browser requests the file again for the download
    res.body?.cancel().catch(() => {})

    if (!res.ok) {
      throw createHttpStatusError(res.status)
    }

    const header = res.headers.get(LAST_MODIFIED_HEADER)
    const lastModified = isValidFileDate(header) ? header : undefined
    if (url.match(pluginFileURLRegex)) {
      // A file stored in Moodle, whatever its type
      return { url, fileName: parseFileNameFromPluginFileURL(url), lastModified }
    }

    if (isWebPageType(res.headers.get("content-type"))) {
      // A web page was returned instead of a file
      const webPage = getWebPageKind(url, resource.href)
      // A link activity may lead to a web page, but the login page is never its target
      const isLoginPageOfMoodle = webPage === NO_FILE_REASON.LOGIN_PAGE
      if (resource.type !== "url" || isLoginPageOfMoodle) {
        throw createNoFileError(webPage)
      }
      if (isLinkToFile(resource)) {
        // A website where a file was announced, e.g. the sign-in page of the site that has it
        throw new UnresolvedFileError(DOWNLOAD_FAILURE.WEB_PAGE, webPage)
      }
      return undefined
    }

    // A file outside of Moodle, where the URL often does not contain the file name
    const fileName =
      parseFileNameFromContentDisposition(res.headers.get("content-disposition")) ||
      parseFileNameFromPluginFileURL(url)
    return { url, fileName, lastModified }
  }

  // There are multiple possibilities how a file can be displayed on the page of an activity
  private findFileOnPage(
    html: string,
    pageURL: string,
    resource: FileResource
  ): { url: string; isLinkTarget: boolean } | undefined {
    const { document } = parseHTML(html)
    const mainRegionHTML = document.querySelector(MAIN_REGION_SELECTOR)
    if (!mainRegionHTML) return undefined

    // Pluginfiles (link, image, embedded document, ...)
    const pluginFileNodes = mainRegionHTML.querySelectorAll(
      ["href", "src", "data"].map((attr) => `[${attr}*="/pluginfile.php"]`).join(",")
    )
    for (const node of Array.from(pluginFileNodes) as Element[]) {
      for (const attr of ["href", "src", "data"]) {
        const value = node.getAttribute(attr) ?? ""
        const isFileOfActivity = value.includes("/pluginfile.php") && !isDescriptionFileURL(value)
        const url = isFileOfActivity ? toAbsoluteURL(value, pageURL) : undefined
        if (url) return { url, isLinkTarget: false }
      }
    }

    // Pluginfile URLs anywhere else in the markup
    const pluginFileURLs = mainRegionHTML.innerHTML.match(getURLRegex("pluginfile")) ?? []
    const pluginFileURL = pluginFileURLs.find((url) => !isDescriptionFileURL(url))
    if (pluginFileURL !== undefined) {
      return { url: pluginFileURL, isLinkTarget: false }
    }

    // Audio and video elements
    for (const type of ["audio", "video"] as const) {
      const sourceElements: Element[] = Array.from(
        mainRegionHTML.querySelectorAll(getQuerySelector(type, this.options))
      )
      const sourceElement = sourceElements.find(
        (element) => !isDescriptionFileURL(element.getAttribute("src") ?? "")
      )
      const url = toAbsoluteURL(sourceElement?.getAttribute("src"), pageURL)
      if (url) return { url, isLinkTarget: false }
    }

    // The link that Moodle shows for a link activity. Any other link on the page is not followed.
    if (resource.type === "url") {
      const linkElement = mainRegionHTML.querySelector(".urlworkaround a[href]")
      const url = toAbsoluteURL(linkElement?.getAttribute("href"), pageURL)
      if (url) return { url, isLinkTarget: true }
    }

    return undefined
  }

  private async downloadFolder(resource: FolderResource) {
    if (this.isCancelled) return

    const { name, href, isInline } = resource

    if (isInline) {
      const fileName = `${sanitizeFileName(name)}.zip`
      await this.download(href, fileName, resource)
      return
    }

    const res = await fetch(href)
    const body = await res.text()
    if (this.isCancelled) return
    // Any other page would pass as an empty folder or as a folder with files of something else
    if (!res.ok) {
      throw createHttpStatusError(res.status)
    }
    const pageURL = res.url || href
    // Only the path, because a login page often holds the address of the folder as a parameter
    const isFolderPage = folderPagePathRegex.test(parseURL(pageURL)?.pathname ?? "")
    if (!isFolderPage) {
      throw createNoFileError(getWebPageKind(pageURL, href))
    }
    const { document } = parseHTML(body)

    const baseURL = getMoodleBaseURL(res.url)

    // Two options here
    // 1. "Download Folder" button is shown --> Download zip via button
    // 2. "Download Folder" button is hidden --> Download all files separately

    const downloadButton = getDownloadButton(document.body)

    const { downloadFolderAsZip } = this.options
    if (downloadFolderAsZip && downloadButton !== null) {
      const downloadIdTag = getDownloadIdTag(document.body)

      if (downloadIdTag === null) {
        throw new Error("Folder download button without id")
      }
      const downloadId = downloadIdTag.getAttribute("value")
      const downloadURL = `${baseURL}/mod/folder/download_folder.php?id=${downloadId}`

      const fileName = `${sanitizeFileName(name)}.zip`
      await this.download(downloadURL, fileName, resource)
    } else {
      // Outside of the main region there are other files, e.g. the site icon in the page head
      const mainRegion = document.querySelector(MAIN_REGION_SELECTOR) ?? document.body
      const fileNodes = mainRegion.querySelectorAll<HTMLAnchorElement>(
        getQuerySelector("pluginfile", this.options)
      )

      // The folder itself is replaced by its files. An empty folder is just removed.
      await this.replaceFile(resource, fileNodes.length)

      for (const fileNode of Array.from(fileNodes)) {
        // Each file is counted on its own from here on
        let fileURL = fileNode.getAttribute("href") ?? ""
        try {
          // Resolved here, because the HTML parser neither resolves relative links nor
          // leaves encoded characters such as %2B alone
          const absoluteURL = toAbsoluteURL(fileURL, res.url || href)
          if (absoluteURL === undefined) {
            throw new Error("Invalid file link in folder")
          }
          fileURL = absoluteURL
          const URLFileName = parseFileNameFromPluginFileURL(fileURL)
          const subfolders = parseSubfoldersFromFolderFileURL(fileURL)
          const fileName = getFileNameInFolders([name, ...subfolders], URLFileName)
          await this.download(fileURL, fileName, resource)
        } catch (err) {
          const linkText = fileNode.textContent?.trim()
          await this.onFailure(err, fileURL, linkText || resource.name)
        }
      }
    }
  }

  private async downloadVideoServiceVideo(resource: VideoServiceResource) {
    if (this.isCancelled) return

    const { name, src } = resource

    let fileName = parseFileNameFromPluginFileURL(src)

    const { useMoodleFileName } = this.options
    if (useMoodleFileName) {
      const fileType = getFileTypeFromURL(fileName)
      if (fileType !== "" && name !== "") {
        fileName = `${sanitizeFileName(name)}.${fileType}`
      }
    }

    await this.download(src, fileName, resource)
  }
}

async function onCancel({ courseLink }: CancelDownloadMessage) {
  for (const startingDownload of startingDownloads.values()) {
    if (startingDownload.courseLink === courseLink) {
      startingDownload.isCancelled = true
    }
  }

  const downloadersOfCourse = Object.values(downloaders).filter(
    (downloader) => downloader.courseLink === courseLink
  )
  for (const downloader of downloadersOfCourse) {
    await downloader.cancel()
    delete downloaders[downloader.id]
    // It ends, and reports what it saved, once the browser has stopped its running files
    if (!downloader.isDone()) {
      cancelledDownloaders.add(downloader)
    }
  }
}

async function onDownload(message: DownloadMessage, tabId?: number) {
  const { id, courseLink, courseName, courseShortcut, resources, options: userOptions } = message
  logger.debug(`Received download message with id ${id}`)

  const isAlreadyRequested = downloaders[id] !== undefined || startingDownloads.has(id)
  if (isAlreadyRequested) {
    logger.debug(`Download with id ${id} already exists`)
    return
  }

  const startingDownload = { courseLink, isCancelled: false }
  startingDownloads.set(id, startingDownload)
  const storedValues = chrome.storage.local.get("options") as Promise<ExtensionStorage>
  const { options: storageOptions } = await storedValues.finally(() => startingDownloads.delete(id))
  if (startingDownload.isCancelled) {
    return
  }

  downloaders[id] = new Downloader(
    id,
    courseLink,
    courseName,
    courseShortcut,
    resources,
    { ...storageOptions, ...userOptions },
    message.diagnostics,
    createSeenMarker(message, tabId)
  )
  keepAliveDuringDownloads(hasDownloaders, isOwnDownload)
}

function getRunningDownloaders(): Downloader[] {
  return [...Object.values(downloaders), ...cancelledDownloaders]
}

function hasDownloaders(): boolean {
  return getRunningDownloaders().length > 0
}

function isOwnDownload(id: number): boolean {
  return getRunningDownloaders().some((downloader) => downloader.isDownloading(id))
}

chrome.downloads.onChanged.addListener(async (downloadDelta) => {
  const { state, id, error } = downloadDelta

  if (state === undefined) return

  const downloader = getRunningDownloaders().find((d) => d.isDownloading(id))

  if (!downloader) {
    // Some other download of the browser, which must not affect the running downloads
    return
  }
  keepAliveDuringDownloads(hasDownloaders, isOwnDownload)

  if (state.current === "interrupted") {
    await downloader.onInterrupted(id, error?.current)
  }

  if (state.current === "complete") {
    await downloader.onCompleted(id)
  }
})

chrome.runtime.onMessage.addListener(async (message: Message, sender) => {
  const { command } = message
  switch (command) {
    case COMMANDS.CANCEL_DOWNLOAD:
      await onCancel(message as CancelDownloadMessage)
      break
    case COMMANDS.DOWNLOAD:
      await onDownload(message as DownloadMessage, sender?.tab?.id)
      break
    default:
      break
  }
})

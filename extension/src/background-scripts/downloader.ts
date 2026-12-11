import pLimit, { LimitFunction } from "p-limit"
import { parseHTML } from "linkedom"

import {
  DownloadMessage,
  DownloadProgressMessage,
  Message,
  ExtensionOptions,
  ExtensionStorage,
  FileResource,
  FolderResource,
  Resource,
  VideoServiceResource,
} from "types"
import { isDebug } from "@shared/helpers"

import {
  parseFileNameFromPluginFileURL,
  getDownloadButton,
  getDownloadIdTag,
  getQuerySelector,
} from "@shared/parser"
import { getURLRegex, getMoodleBaseURL } from "@shared/regexHelpers"
import { getFileTypeFromURL, sanitizeFileName, padNumber } from "./helpers"
import { sendLog, sendDownloadData } from "./tracker"
import logger from "@shared/logger"
import { COMMANDS } from "@shared/constants"

let downloaders: Record<number, Downloader> = {}

export class Downloader {
  id: string
  courseLink: string
  courseName: string
  courseShortcut: string
  resources: Resource[]
  options: ExtensionOptions

  private createdAt: number
  private sentData: boolean
  private isCancelled: boolean
  private fileCount: number
  private byteCount: number
  private addCount: number
  private removeCount: number
  private errorCount: number
  private interruptCount: number
  private inProgress: Set<number>
  private finished: number[]

  private prepLimit: LimitFunction
  private downloadLimit: LimitFunction
  private retryInterval: number

  constructor(
    id: string,
    courseLink: string,
    courseName: string,
    courseShortcut: string,
    resources: Resource[],
    options: ExtensionOptions
  ) {
    this.id = id
    this.courseLink = courseLink
    this.courseName = courseName
    this.courseShortcut = courseShortcut
    this.resources = resources
    this.options = options

    this.createdAt = Date.now()
    this.sentData = false
    this.isCancelled = false
    this.fileCount = 0
    this.byteCount = 0
    this.addCount = 0
    this.removeCount = 0
    this.errorCount = 0
    this.interruptCount = 0
    this.inProgress = new Set()
    this.finished = []

    // Concurrent download limiting
    this.prepLimit = pLimit(this.options.maxConcurrentDownloads)
    this.downloadLimit = pLimit(this.options.maxConcurrentDownloads)
    this.retryInterval = 1000

    this.start()
  }

  async cancel() {
    this.isCancelled = true

    for (const id of this.inProgress) {
      await chrome.downloads.cancel(id)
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

  isDownloading(id: number): boolean {
    return this.inProgress.has(id)
  }

  isDone() {
    return this.finished.length === this.fileCount
  }

  isMostRecent() {
    return this.createdAt === Math.max(...Object.values(downloaders).map((d) => d.createdAt))
  }

  async onCompleted(id: number) {
    try {
      const [downloadItem] = await chrome.downloads.search({ id })
      this.byteCount += downloadItem?.fileSize ?? 0
    } catch (err) {
      // The size is only used for statistics
      logger.error(err)
    }
    this.inProgress.delete(id)
    this.finished.push(id)

    await this.onUpdate()
  }

  async onInterrupted(id: number) {
    this.interruptCount++
    this.fileCount--
    this.inProgress.delete(id)

    await this.onUpdate()
  }

  private async onError() {
    this.errorCount++
    this.fileCount--

    await this.onUpdate()
  }

  // Counts a file as failed. A file that is neither saved nor counted keeps the download from
  // ever finishing, so everything that can go wrong for a file has to end up here.
  private async onFailure(err: unknown, url: string, fileName?: string) {
    logger.error(err)

    // A cancelled download has already written off all of its remaining files
    if (this.isCancelled) return

    const errorMessage = err instanceof Error ? err.message : String(err)
    sendLog({ errorMessage, url, fileName })
    await this.onError()
  }

  private async start() {
    this.addFiles(this.resources.length)

    for (const r of this.resources) {
      this.prepLimit(() => this.prepare(r))
    }
  }

  private async prepare(r: Resource) {
    // Cancelling has already removed all files that were not started
    if (this.isCancelled) return

    try {
      switch (r.type) {
        case "file":
          await this.downloadFile(r as FileResource)
          break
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
          await this.removeFiles(1)
          break
      }
    } catch (err) {
      await this.onFailure(err, r.href)
    }
  }

  private async addFiles(n: number) {
    this.addCount += n
    this.fileCount += n

    await this.onUpdate()
  }

  // Replaces one expected file (e.g. a folder) by the n files it turned out to consist of.
  // Done in one step, because removing the one file first can make the download look finished.
  private async replaceFile(n: number) {
    this.removeCount += 1
    this.addCount += n
    this.fileCount += n - 1

    await this.onUpdate()
  }

  private async removeFiles(n: number) {
    this.removeCount += n
    this.fileCount -= n

    await this.onUpdate()
  }

  private async onDownloadStart(id: number) {
    this.inProgress.add(id)

    await this.onUpdate()
  }

  private async onUpdate() {
    // Check if all downloads have completed
    if (this.isDone() && !this.sentData) {
      // All downloads have finished
      this.sentData = true
      const fileCount = this.fileCount
      sendDownloadData({
        fileCount,
        byteCount: this.byteCount,
        errorCount: this.errorCount,
        interruptCount: this.interruptCount,
        addCount: this.addCount,
        removeCount: this.removeCount,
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

    this.sendProgress()
  }

  private sendProgress() {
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
      } satisfies DownloadProgressMessage)

      // Nobody listens while the popup is closed
      if (sending instanceof Promise) {
        sending.catch(() => {})
      }
    } catch (err) {
      logger.debug(err)
    }
  }

  private async download(href: string, fileName: string, resource: FileResource | FolderResource) {
    if (this.isCancelled) return

    let filePath: string
    try {
      filePath = this.buildFilePath(fileName, resource)
    } catch (err) {
      await this.onFailure(err, href, fileName)
      return
    }

    // logger.debug(filePath)
    // logger.debug(href)
    if (isDebug) {
      // return
    }

    const startDownload = async () => {
      if (this.isCancelled) {
        return
      }

      if (this.inProgress.size < this.options.maxConcurrentDownloads) {
        try {
          const id = await chrome.downloads.download({ url: href, filename: filePath })
          logger.debug(`Started download with id ${id} ${filePath}`)
          await this.onDownloadStart(id)
        } catch (err) {
          await this.onFailure(err, href, filePath)
        }
      } else {
        setTimeout(() => {
          this.downloadLimit(startDownload)
        }, this.retryInterval)
      }
    }

    this.downloadLimit(startDownload)
  }

  private buildFilePath(fileName: string, resource: FileResource | FolderResource): string {
    const { lastModified, resourceIndex, section, sectionIndex } = resource

    // Remove illegal characters from possible filename parts
    const cleanCourseShortcut = sanitizeFileName(this.courseShortcut, "_") || "Unknown Shortcut"
    const cleanCourseName = sanitizeFileName(this.courseName, "") || "Unknown Course"
    const cleanSectionName = sanitizeFileName(section) || "Unknown Section"
    const cleanFileName = sanitizeFileName(fileName).replace("{slash}", "/")

    let filePath = cleanFileName

    if (
      this.options.detectFileUpdates &&
      this.options.prependLastModifiedToFileName &&
      lastModified !== undefined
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

    // Apply all options to filename
    if (this.options.prependFileIndexToFileName) {
      filePath = `${padNumber(resourceIndex, 3)}_${filePath}`
    }

    if (this.options.prependSectionToFileName) {
      filePath = `${cleanSectionName}_${filePath}`
    }

    if (this.options.prependSectionIndexToFileName) {
      filePath = `${padNumber(sectionIndex, 2)}_${filePath}`
    }

    if (this.options.prependCourseNameToFileName) {
      filePath = `${cleanCourseName}_${filePath}`
    }

    if (this.options.prependCourseShortcutToFileName) {
      filePath = `${cleanCourseShortcut}_${filePath}`
    }

    switch (this.options.folderStructure) {
      case "CourseFile":
        if (cleanCourseName !== "") {
          filePath = `${cleanCourseName}/${filePath}`
        }

        break
      case "CourseSectionFile":
        if (cleanCourseName !== "") {
          if (cleanSectionName !== "") {
            const sectionFolderName = this.options.prependSectionIndexToFolderName
              ? `${padNumber(sectionIndex, 2)}_${cleanSectionName}`
              : cleanSectionName
            filePath = `${cleanCourseName}/${sectionFolderName}/${filePath}`
          } else {
            filePath = `${cleanCourseName}/${filePath}`
          }
        }
        break
      default:
        break
    }

    if (this.options.saveToMoodleFolder) {
      filePath = `Moodle/${filePath}`
    }

    return filePath
  }

  private async downloadPluginFile(resource: FileResource) {
    if (this.isCancelled) return

    const { href, partOfFolder } = resource
    let { name: fileName } = resource
    if (partOfFolder) {
      const folderName = sanitizeFileName(partOfFolder)
      fileName = `${folderName}{slash}${fileName}`
    }

    await this.download(href, fileName, resource)
  }

  private async downloadFile(resource: FileResource) {
    if (this.isCancelled) return

    // Fetch the href to get the actual download URL
    const res = await fetch(resource.href)
    if (this.isCancelled) return

    let downloadURL = res.url

    // Sometimes (e.g. for images) Moodle returns HTML with the file embedded
    if (res.url.match(getURLRegex("file")) || res.url.match(getURLRegex("url"))) {
      const body = await res.text()
      const { document } = parseHTML(body)
      const mainRegionHTML = document.querySelector("#region-main")
      if (mainRegionHTML) {
        // There are multiple possibilities how files could be displayed

        // Pluginfiles
        const pluginFileURLRegex = getURLRegex("pluginfile")
        const pluginFileURLMatch = mainRegionHTML.innerHTML.match(pluginFileURLRegex)

        // Audio element
        const audioQuerySelector = getQuerySelector("audio", this.options)
        const audioSrcElement = mainRegionHTML.querySelector(audioQuerySelector)

        // Video element
        const videoQuerySelector = getQuerySelector("video", this.options)
        const videoSrcElement = mainRegionHTML.querySelector(videoQuerySelector)

        // External link
        const moodleURL = getMoodleBaseURL(res.url)
        const externalATag: HTMLAnchorElement | null = mainRegionHTML.querySelector(
          `a:not([href^="${moodleURL}"])`
        )

        if (pluginFileURLMatch) {
          downloadURL = pluginFileURLMatch.shift() || ""
        } else if (audioSrcElement) {
          downloadURL = (audioSrcElement as HTMLSourceElement).src
        } else if (videoSrcElement) {
          downloadURL = (videoSrcElement as HTMLSourceElement).src
        } else if (externalATag) {
          downloadURL = externalATag.href
        }
      }
    }

    let fileName = parseFileNameFromPluginFileURL(downloadURL)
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

    downloadURL = downloadURL.replace(/\"\ onclick.*/gi, "") // Fix trailing %22%20onclick issue

    await this.download(downloadURL, fileName, resource)
  }

  private async downloadFolder(resource: FolderResource) {
    if (this.isCancelled) return

    const { name, href, isInline } = resource

    if (isInline) {
      const fileName = `${sanitizeFileName(name)}.zip`
      await this.download(href, fileName, resource)
      return
    }

    // Fetch the href to get the actual download URL
    const res = await fetch(href)
    const body = await res.text()
    if (this.isCancelled) return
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
      // Downloading folder content as individual files
      const fileNodes = document.querySelectorAll<HTMLAnchorElement>(
        getQuerySelector("pluginfile", this.options)
      )
      const cleanFolderName = sanitizeFileName(name)

      // The folder itself is replaced by its files. An empty folder is just removed.
      await this.replaceFile(fileNodes.length)

      for (const fileNode of Array.from(fileNodes)) {
        // Each file is counted on its own from here on
        let fileURL = fileNode.getAttribute("href") ?? ""
        try {
          fileURL = fileNode.href // Throws for a malformed link
          const URLFileName = parseFileNameFromPluginFileURL(fileURL)
          const fileName = `${cleanFolderName}{slash}${URLFileName}`
          await this.download(fileURL, fileName, resource)
        } catch (err) {
          await this.onFailure(err, fileURL)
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

async function onCancel() {
  for (const downloader of Object.values(downloaders)) {
    await downloader.cancel()
  }
  downloaders = {}
}

async function onDownload(message: DownloadMessage) {
  const { id, courseLink, courseName, courseShortcut, resources, options: userOptions } = message
  logger.debug(`Received download message with id ${id}`)

  if (downloaders[id]) {
    logger.debug(`Download with id ${id} already exists`)
    return
  }

  const { options: storageOptions } = (await chrome.storage.local.get(
    "options"
  )) as ExtensionStorage
  const options = { ...storageOptions, ...userOptions }

  // Create and register the downloader
  const downloader = new Downloader(id, courseLink, courseName, courseShortcut, resources, options)
  downloaders[downloader.id] = downloader
}

chrome.downloads.onChanged.addListener(async (downloadDelta) => {
  const { state, id } = downloadDelta

  if (state === undefined) return

  // Find the downloader to which the download belongs to
  let downloader: Downloader | undefined
  for (const d of Object.values(downloaders)) {
    if (d.isDownloading(id)) {
      logger.debug(`Found downloader with id ${d.id}`)
      downloader = d
    }
  }

  if (!downloader) {
    // Some other download of the browser, which must not affect the running downloads
    return
  }

  if (state.current === "interrupted") {
    await downloader.onInterrupted(id)
  }

  if (state.current === "complete") {
    await downloader.onCompleted(id)
  }

  if (downloader.isDone()) {
    delete downloaders[downloader.id]
  }
})

chrome.runtime.onMessage.addListener(async (message: Message) => {
  const { command } = message
  switch (command) {
    case COMMANDS.CANCEL_DOWNLOAD:
      await onCancel()
      break
    case COMMANDS.DOWNLOAD:
      await onDownload(message as DownloadMessage)
      break
    default:
      break
  }
})

import pLimit from "p-limit"
import {
  Activity,
  CourseData,
  ExtensionOptions,
  FileResource,
  FolderResource,
  Resource,
  SupportedPage,
} from "types"
import { type FileType, getFileTypeOfFileName, getFileTypeOfMoodleIcon } from "@shared/fileTypes"
import * as parser from "@shared/parser"
import { getMoodleBaseURL, getURLRegex } from "@shared/regexHelpers"
import logger from "@shared/logger"
import { isFolderFileURL, parseSubfoldersFromFolderFileURL } from "@shared/folderPage"
import {
  SECTION_NUMBERING,
  SectionNumbering,
  getSectionIndexOfMoodleNumber,
} from "@shared/sectionNumbering"
import { CourseSections } from "../course-context/courseContext"
import { PageStorage, chromePageStorage } from "../tracking/pageStorage"
import {
  applyTracking,
  countUpdates,
  markActivitiesAsSeen,
  markResourcesAsSeen,
} from "../tracking/tracking"

export const MODULE_SELECTOR = "li[id^='module-']"
const MEDIA_CONTAINER_SELECTOR = "video, audio"
const IMAGE_TAG_NAME = "IMG"
const ANCHOR_SELECTOR = "a"
const HEAD_REQUEST_METHOD = "HEAD"
const LAST_MODIFIED_HEADER = "last-modified"
export const MAX_CONCURRENT_HEAD_REQUESTS = 6

// Until Moodle 5.1 a script redraws the files of a folder. It leaves out the content of every
// subfolder that is closed. The script is the TreeView of YUI 2, which marks the button that opens
// a subfolder with ygtvtp, or ygtvlp for the last one in a list (t = top, l = last, p = plus).
const CLOSED_SUBFOLDER_SELECTOR = "[class*='ygtvtp'], [class*='ygtvlp']"

function hasClosedSubfolder(container: HTMLElement): boolean {
  return container.querySelector(CLOSED_SUBFOLDER_SELECTOR) !== null
}

const courseURLRegex = getURLRegex("course")

abstract class MoodlePage {
  abstract readonly pageType: SupportedPage
  link: string
  HTMLDocument: Document
  mainHTML: HTMLElement | null
  name: string
  shortcut: string
  title: string
  isFirstScan: boolean
  isCoursePage: boolean
  options: ExtensionOptions

  resources: Resource[]
  activities: Activity[]
  protected sections = new CourseSections()
  sectionNumbering: SectionNumbering

  /** Files whose date could not be looked up in this scan. */
  private unknownLastModified = new Set<string>()
  private scannedPluginFileNodes = new Set<HTMLElement>()
  private scannedFolderContainers = new Set<HTMLElement>()
  private seenHrefsByMediaContainer = new Map<HTMLElement, Set<string>>()

  /** The page as Moodle sends it. Only loaded when a script left out files of closed subfolders. */
  private pageBeforeScripts?: Promise<Document | undefined>
  private storage?: PageStorage

  /** The ZIP file of each folder that shows its files on the course page and offers one. */
  private readonly folderArchiveURLByModule = new Map<HTMLElement, string>()

  constructor(link: string, HTMLDocument: Document, options: ExtensionOptions) {
    this.link = link
    this.HTMLDocument = HTMLDocument
    this.mainHTML = HTMLDocument.querySelector<HTMLElement>(parser.MAIN_REGION_SELECTOR)
    this.options = options
    this.name = this.parseCourseName(HTMLDocument, options)
    this.shortcut = this.parseCourseShortcut(HTMLDocument, options)
    this.title = parser.parseCourseNameFromCoursePage(HTMLDocument, options)
    this.isFirstScan = true
    this.isCoursePage = !!link.match(courseURLRegex)

    this.resources = []
    this.activities = []
    this.sectionNumbering = SECTION_NUMBERING.MOODLE
  }

  protected parseCourseName(HTMLDocument: Document, options: ExtensionOptions): string {
    return parser.parseCourseNameFromCoursePage(HTMLDocument, options)
  }

  protected parseCourseShortcut(HTMLDocument: Document, options: ExtensionOptions): string {
    return parser.parseCourseShortcut(HTMLDocument, options)
  }

  protected getSectionName(node: HTMLElement): string {
    return parser.parseSectionName(node, this.HTMLDocument, this.options)
  }

  protected getSectionIndex(section: string, node: HTMLElement, href: string): number {
    const moodleNumber = parser.parseSectionNumber(node)
    this.sections.recordItem(section, moodleNumber, href)

    const usesCourseNumbering = this.sectionNumbering === SECTION_NUMBERING.COURSE
    if (usesCourseNumbering || moodleNumber === undefined) {
      return this.sections.getPosition(section)
    }
    return getSectionIndexOfMoodleNumber(moodleNumber)
  }

  protected async beforeDetection(storage: PageStorage): Promise<void> {}

  protected async afterDetection(storage: PageStorage): Promise<void> {}

  protected isIgnoredElement(_node: HTMLElement): boolean {
    return false
  }

  /**
   * Asks Moodle when a file was last changed. Only done when the user wants updated files to
   * be detected.
   *
   * The request can fail without anything being wrong with the course: the link of a URL
   * activity leads to another website, whose answer the browser does not let a page read, or
   * the network drops the request. The scan goes on without the date in that case.
   */
  private async getLastModifiedHeader(href: string): Promise<string | undefined> {
    try {
      const headResponse = await fetch(href, {
        method: HEAD_REQUEST_METHOD,
      })
      if (!headResponse.ok) {
        logger.debug(`Could not look up the date of ${href} (status ${headResponse.status})`)
        this.unknownLastModified.add(href)
        return undefined
      }
      return headResponse.headers.get(LAST_MODIFIED_HEADER) ?? undefined
    } catch (error) {
      logger.debug(error, `Could not look up the date of ${href}`)
      this.unknownLastModified.add(href)
      return undefined
    }
  }

  private async populateLastModifiedHeaders(): Promise<void> {
    if (!this.options.detectFileUpdates || this.resources.length === 0) {
      return
    }

    const resourcesByHref = new Map<string, Resource[]>()
    for (const resource of this.resources) {
      const matchingResources = resourcesByHref.get(resource.href)
      if (matchingResources) {
        matchingResources.push(resource)
      } else {
        resourcesByHref.set(resource.href, [resource])
      }
    }

    const limit = pLimit(MAX_CONCURRENT_HEAD_REQUESTS)
    await Promise.all(
      Array.from(resourcesByHref.entries()).map(([href, resources]) =>
        limit(async () => {
          const lastModified = await this.getLastModifiedHeader(href)
          for (const resource of resources) {
            resource.lastModified = lastModified
          }
        })
      )
    )
  }

  private getFileTypeOfModule(node: HTMLElement, name: string): FileType | undefined {
    const iconName = parser.parseFileIconNameFromNode(node)
    const fileTypeOfIcon = iconName === undefined ? undefined : getFileTypeOfMoodleIcon(iconName)
    // The name is a title the teacher typed, while Moodle picks the icon from the real file
    return fileTypeOfIcon ?? getFileTypeOfFileName(name)
  }

  private addFile(node: HTMLElement, type: "file" | "url"): void {
    const href = parser.parseURLFromNode(node, type, this.options)
    if (href === "") return

    const section = this.getSectionName(node)
    const sectionIndex = this.getSectionIndex(section, node, href)
    const name = parser.parseFileNameFromNode(node)
    const resource: FileResource = {
      href,
      name,
      fileType: this.getFileTypeOfModule(node, name),
      section,
      type,
      isNew: false,
      isUpdated: false,
      resourceIndex: this.resources.length + 1,
      sectionIndex,
      lastModified: undefined,
    }

    this.resources.push(resource)
  }

  /** The ZIP file of a folder that contains the file and is to be saved in its place. */
  protected getFolderArchiveURLOfFile(node: HTMLElement, href: string): string | undefined {
    if (this.folderArchiveURLByModule.size === 0 || !isFolderFileURL(href)) {
      return undefined
    }

    const module = node.closest<HTMLElement>(MODULE_SELECTOR)
    return module === null ? undefined : this.folderArchiveURLByModule.get(module)
  }

  protected async addFolderFiles(
    container: HTMLElement,
    folderName: string,
    types: ReadonlyArray<"pluginfile" | "media"> = ["pluginfile", "media"]
  ): Promise<void> {
    this.scannedFolderContainers.add(container)
    const selectors = types.map((type) => parser.getQuerySelector(type, this.options))

    // The script can redraw the folder during the scan, so nothing may happen between these two
    const liveNodes = selectors.flatMap((selector) =>
      Array.from(container.querySelectorAll<HTMLElement>(selector))
    )
    const isMissingFiles = hasClosedSubfolder(container)

    const liveCountsByHref = new Map<string, number>()
    const countedLiveNodes = new Set<HTMLElement>()
    for (const node of liveNodes) {
      const href = this.addPluginFile(node, folderName, container)
      if (href !== undefined) {
        countedLiveNodes.add(node)
        liveCountsByHref.set(href, (liveCountsByHref.get(href) ?? 0) + 1)
      }
    }
    if (!isMissingFiles) {
      return
    }

    this.pageBeforeScripts ??= this.loadPageBeforeScripts()
    const completeContainer = (await this.pageBeforeScripts)?.getElementById(container.id)
    const reconciliationContainer = completeContainer ?? container

    const completeNodes = selectors.flatMap((selector) =>
      Array.from(reconciliationContainer.querySelectorAll<HTMLElement>(selector))
    )
    const nodesToReconcile: HTMLElement[] = []
    for (const node of completeNodes) {
      if (countedLiveNodes.has(node)) {
        const href = parser.parseURLFromNode(node, "pluginfile", this.options)
        if (href) {
          const remainingLiveCount = liveCountsByHref.get(href) ?? 0
          if (remainingLiveCount > 0) {
            liveCountsByHref.set(href, remainingLiveCount - 1)
          }
        }
        continue
      }
      nodesToReconcile.push(node)
    }

    for (const node of nodesToReconcile) {
      const href = parser.parseURLFromNode(node, "pluginfile", this.options)
      if (!href) {
        continue
      }

      if (this.isImageWrappedBySamePluginFileLink(node, href)) {
        continue
      }

      const seenHrefsInMediaContainer = this.getSeenHrefsInMediaContainer(node)
      if (seenHrefsInMediaContainer?.has(href)) {
        continue
      }

      const remainingLiveCount = liveCountsByHref.get(href) ?? 0
      if (remainingLiveCount > 0) {
        seenHrefsInMediaContainer?.add(href)
        liveCountsByHref.set(href, remainingLiveCount - 1)
        continue
      }

      this.addPluginFile(node, folderName, container)
    }
  }

  private getSeenHrefsInMediaContainer(node: HTMLElement): Set<string> | undefined {
    const mediaContainer = node.closest<HTMLElement>(MEDIA_CONTAINER_SELECTOR)
    if (mediaContainer === null) {
      return undefined
    }

    let seenHrefs = this.seenHrefsByMediaContainer.get(mediaContainer)
    if (!seenHrefs) {
      seenHrefs = new Set<string>()
      this.seenHrefsByMediaContainer.set(mediaContainer, seenHrefs)
    }
    return seenHrefs
  }

  private isInsideScannedFolderContainer(node: HTMLElement): boolean {
    if (this.scannedFolderContainers.size === 0) {
      return false
    }

    let current: HTMLElement | null = node
    while (current !== null) {
      if (this.scannedFolderContainers.has(current)) {
        return true
      }
      current = current.parentElement
    }
    return false
  }

  private isImageWrappedBySamePluginFileLink(node: HTMLElement, href: string): boolean {
    if (node.tagName.toUpperCase() !== IMAGE_TAG_NAME) {
      return false
    }

    const enclosingLink = node.closest<HTMLElement>(ANCHOR_SELECTOR)
    if (enclosingLink === null) {
      return false
    }

    return parser.parseURLFromNode(enclosingLink, "pluginfile", this.options) === href
  }

  private addPluginFile(
    node: HTMLElement,
    folderName?: string,
    placeOnPage: HTMLElement = node
  ): string | undefined {
    const isPageWidePass = folderName === undefined
    if (isPageWidePass && this.isInsideScannedFolderContainer(node)) {
      return undefined
    }
    if (this.scannedPluginFileNodes.has(node)) {
      return undefined
    }
    this.scannedPluginFileNodes.add(node)

    const href = parser.parseURLFromNode(node, "pluginfile", this.options)
    if (!href) {
      return undefined
    }

    if (this.isImageWrappedBySamePluginFileLink(node, href)) {
      return undefined
    }

    const seenHrefsInMediaContainer = this.getSeenHrefsInMediaContainer(node)
    if (seenHrefsInMediaContainer?.has(href)) {
      return undefined
    }
    seenHrefsInMediaContainer?.add(href)

    const subfolders = folderName === undefined ? [] : parseSubfoldersFromFolderFileURL(href)
    const folderArchiveURL = this.getFolderArchiveURLOfFile(placeOnPage, href)
    const section = this.getSectionName(placeOnPage)
    const sectionIndex = this.getSectionIndex(section, placeOnPage, href)
    const name = parser.parseFileNameFromPluginFileURL(href)
    const resource: FileResource = {
      href,
      name,
      fileType: getFileTypeOfFileName(name),
      section,
      type: "pluginfile",
      partOfFolder: folderName ?? "",
      ...(subfolders.length > 0 && { subfolders }),
      ...(folderArchiveURL !== undefined && { folderArchiveURL }),
      isNew: false,
      isUpdated: false,
      resourceIndex: this.resources.length + 1,
      sectionIndex,
      lastModified: undefined,
    }

    this.resources.push(resource)
    return href
  }

  /**
   * Tells whether a link activity points to a file. Moodle shows a file type icon for those.
   * Every other link leads to a website, which cannot be downloaded.
   */
  private isLinkToFile(node: HTMLElement): boolean {
    return parser.parseFileIconNameFromNode(node) !== undefined
  }

  /** The address of the ZIP file of a folder, if the user wants it and Moodle offers it. */
  protected getFolderArchiveURL(node: HTMLElement): string | undefined {
    if (!this.options.downloadFolderAsZip) {
      return undefined
    }

    const downloadForm = parser.getDownloadButton(node)
    if (downloadForm === null) {
      return undefined
    }

    const downloadId = parser.getDownloadIdTag(downloadForm)?.getAttribute("value")
    if (!downloadId) {
      return undefined
    }

    const baseURL = getMoodleBaseURL(this.link)
    return `${baseURL}/mod/folder/download_folder.php?id=${downloadId}`
  }

  private addLinkedFolder(node: HTMLElement, href: string, name: string): void {
    const section = this.getSectionName(node)
    const sectionIndex = this.getSectionIndex(section, node, href)
    const resource: FolderResource = {
      href,
      name,
      isInline: false,
      section,
      type: "folder",
      isNew: false,
      isUpdated: false,
      resourceIndex: this.resources.length + 1,
      sectionIndex,
      lastModified: undefined,
    }

    this.resources.push(resource)
  }

  private async addFolder(node: HTMLElement): Promise<void> {
    const name = parser.parseFileNameFromNode(node)
    const href = parser.parseURLFromNode(node, "folder", this.options)
    if (href !== "") {
      this.addLinkedFolder(node, href, name)
      return
    }

    // The folder shows its files on the course page
    const folderArchiveURL = this.getFolderArchiveURL(node)
    if (folderArchiveURL !== undefined) {
      this.folderArchiveURLByModule.set(node, folderArchiveURL)
    }
    await this.addFolderFiles(node, name)
  }

  private addActivityNode(node: HTMLElement): void {
    if (!this.isCoursePage) {
      return
    }

    const href = parser.parseURLFromNode(node, "activity", this.options)
    const section = this.getSectionName(node)
    const sectionIndex = this.getSectionIndex(section, node, href)
    if (href === "") return

    const activity: Activity = {
      href,
      name: parser.parseActivityNameFromNode(node),
      section,
      isNew: false,
      isUpdated: false,
      type: "activity",
      activityType: parser.parseActivityTypeFromNode(node),
      resourceIndex: this.activities.length + 1,
      sectionIndex,
    }

    this.activities.push(activity)
  }

  protected async detectResourcesAndActivities(options: ExtensionOptions): Promise<void> {
    this.resources = []
    this.activities = []
    this.sections = new CourseSections()
    this.scannedPluginFileNodes.clear()
    this.scannedFolderContainers.clear()
    this.seenHrefsByMediaContainer.clear()
    this.unknownLastModified = new Set()
    this.folderArchiveURLByModule.clear()

    this.options = options

    if (!this.mainHTML) {
      return
    }

    await this.addItemsOfPage(this.mainHTML)
    await this.populateLastModifiedHeaders()

    logger.debug(
      { resourceCount: this.resources.length, activityCount: this.activities.length },
      "Resource and activity detection finished"
    )
  }

  protected async addItemsOfPage(mainHTML: HTMLElement): Promise<void> {
    const modules = Array.from(mainHTML.querySelectorAll<HTMLElement>(MODULE_SELECTOR)).filter(
      (node) => !this.isIgnoredElement(node)
    )
    if (modules.length > 0) {
      for (const node of modules) {
        const isFile = node.classList.contains("resource")
        const isFolder = node.classList.contains("folder")
        const isURL = node.classList.contains("url")
        const isSubsection = node.classList.contains("modtype_subsection")

        if (isSubsection) {
          // A subsection (Moodle 4.5) only groups other modules, which are in this list too
          continue
        }

        if (isFile) {
          this.addFile(node, "file")
        } else if (isFolder) {
          await this.addFolder(node)
        } else if (isURL) {
          if (this.isLinkToFile(node)) {
            this.addFile(node, "url")
          } else if (parser.parseURLFromNode(node, "activity", this.options) !== "") {
            // A link to a website is not a file but still something the course offers
            this.addActivityNode(node)
          }
        } else {
          this.addActivityNode(node)
        }
      }

      // Check for pluginfiles that could be anywhere on the page
      const pluginFileNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("pluginfile", this.options))
      ).filter((node) => !this.isIgnoredElement(node))
      const mediaFileNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("media", this.options))
      ).filter((node) => !this.isIgnoredElement(node))
      for (const node of pluginFileNodes) {
        this.addPluginFile(node)
      }
      for (const node of mediaFileNodes) {
        this.addPluginFile(node)
      }
    } else {
      // Backup solution that is a little more brute force
      const fileNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("file", this.options))
      ).filter((node) => !this.isIgnoredElement(node))
      const pluginFileNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("pluginfile", this.options))
      ).filter((node) => !this.isIgnoredElement(node))
      const urlFileNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("url", this.options))
      ).filter((node) => !this.isIgnoredElement(node) && this.isLinkToFile(node))
      const mediaFileNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("media", this.options))
      ).filter((node) => !this.isIgnoredElement(node))
      const folderNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("folder", this.options))
      ).filter((node) => !this.isIgnoredElement(node))
      const activities = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("activity", this.options))
      ).filter((node) => !this.isIgnoredElement(node))

      for (const node of fileNodes) {
        this.addFile(node, "file")
      }
      for (const node of pluginFileNodes) {
        this.addPluginFile(node)
      }
      for (const node of urlFileNodes) {
        this.addFile(node, "url")
      }
      for (const node of mediaFileNodes) {
        this.addPluginFile(node)
      }
      for (const node of folderNodes) {
        await this.addFolder(node)
      }
      for (const node of activities) {
        this.addActivityNode(node)
      }
    }
  }

  private async loadPageBeforeScripts(): Promise<Document | undefined> {
    try {
      return await this.storage?.fetchDocument?.(this.link)
    } catch (error) {
      logger.debug({ error }, `Could not load the closed subfolders of ${this.link}`)
      return undefined
    }
  }

  /**
   * Version 1.59 listed a folder on the course page as its ZIP file. It did not list files in
   * closed subfolders, but they were part of that ZIP file. So the files in subfolders are not
   * new for a student who has seen it.
   */
  private addFilesSeenAsFolderArchive(stored: CourseData): CourseData {
    const seenHrefs = new Set(stored.seenResources)
    const filesSeenAsFolderArchive = this.resources.filter(({ subfolders, folderArchiveURL }) => {
      const wasFolderArchiveSeen = folderArchiveURL !== undefined && seenHrefs.has(folderArchiveURL)
      return wasFolderArchiveSeen && subfolders !== undefined
    })
    if (filesSeenAsFolderArchive.length === 0) {
      return stored
    }

    return markResourcesAsSeen(stored, [], filesSeenAsFolderArchive)
  }

  async scan(storage: PageStorage = chromePageStorage): Promise<void> {
    if (!this.mainHTML) {
      this.isFirstScan = (await storage.getPageData(this.link)) === undefined
      return
    }

    this.sectionNumbering = await storage.getSectionNumbering()
    this.storage = storage
    this.pageBeforeScripts = undefined
    if (hasClosedSubfolder(this.mainHTML)) {
      // Loaded before the detection, because the popup can ask for the resources at any time
      // and the detection starts with an empty list
      this.pageBeforeScripts = this.loadPageBeforeScripts()
      await this.pageBeforeScripts
    }
    await this.beforeDetection(storage)
    await this.detectResourcesAndActivities(await storage.getOptions())
    await this.afterDetection(storage)

    const storedPageData = await storage.getPageData(this.link)

    this.isFirstScan = storedPageData === undefined

    // A file whose date could not be looked up this time is not reported as updated: it keeps
    // the date that is known from earlier scans.
    for (const resource of this.resources) {
      if (this.unknownLastModified.has(resource.href)) {
        resource.lastModified = storedPageData?.lastModifiedHeaders?.[resource.href]
      }
    }

    const knownPageData = storedPageData && this.addFilesSeenAsFolderArchive(storedPageData)
    const { resources, activities, data } = applyTracking(this, knownPageData, this.options)
    this.resources = resources
    this.activities = activities

    logger.debug({ data }, `Storing page data in local storage for ${this.link}`)
    await storage.setPageData(this.link, data)
  }

  async updateStoredResources(
    downloadedResources?: Resource[],
    storage: PageStorage = chromePageStorage
  ): Promise<CourseData> {
    const storedPageData = await storage.getPageData(this.link)
    if (!storedPageData) throw new Error(`No stored data for ${this.link}`)

    logger.debug(downloadedResources, "Adding resources to list of seen resources")
    const updatedPageData = markResourcesAsSeen(storedPageData, this.resources, downloadedResources)

    logger.debug(updatedPageData, "Storing updated page data in local storage")
    await storage.setPageData(this.link, updatedPageData)
    return updatedPageData
  }

  async updateStoredActivities(storage: PageStorage = chromePageStorage): Promise<CourseData> {
    const storedPageData = await storage.getPageData(this.link)
    if (!storedPageData) throw new Error(`No stored data for ${this.link}`)

    logger.debug(storedPageData.newActivities, "Adding activities to list of seen activities")
    const updatedPageData = markActivitiesAsSeen(storedPageData)
    await storage.setPageData(this.link, updatedPageData)
    return updatedPageData
  }

  getNumberOfUpdates(): number {
    return countUpdates(this)
  }
}

export default MoodlePage

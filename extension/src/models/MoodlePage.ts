import {
  Activity,
  CourseData,
  ExtensionOptions,
  FileResource,
  FolderResource,
  Resource,
  SupportedPage,
} from "types"
import {
  FILE_TYPES,
  type FileType,
  getFileTypeOfFileName,
  getFileTypeOfMoodleIcon,
} from "@shared/fileTypes"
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
import { SeenMarking, countUpdates, showStoredUpdates } from "../tracking/tracking"

const MODULE_SELECTOR = "li[id^='module-']"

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

  /** What the last completed scan found. A running scan collects into the found lists. */
  resources: Resource[]
  activities: Activity[]
  protected foundResources: Resource[] = []
  private foundActivities: Activity[] = []
  protected sections = new CourseSections()
  sectionNumbering: SectionNumbering

  /** Files whose date could not be looked up in this scan. */
  private unknownLastModified = new Set<string>()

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

  /**
   * Asks Moodle when a file was last changed. Only done when the user wants updated files to
   * be detected.
   *
   * The request can fail without anything being wrong with the course: the link of a URL
   * activity leads to another website, whose answer the browser does not let a page read, or
   * the network drops the request. The scan goes on without the date in that case.
   */
  private async getLastModifiedHeader(href: string): Promise<string | undefined> {
    if (!this.options.detectFileUpdates) return undefined

    try {
      const headResponse = await fetch(href, {
        method: "HEAD",
      })
      const lastModified = headResponse.headers.get("last-modified") ?? undefined
      if (lastModified === undefined) {
        // Some sites tell the date of a file only when it is downloaded
        this.unknownLastModified.add(href)
      }
      return lastModified
    } catch (error) {
      logger.debug(error, `Could not look up the date of ${href}`)
      this.unknownLastModified.add(href)
      return undefined
    }
  }

  private getFileTypeOfIcon(node: HTMLElement): FileType | undefined {
    const iconName = parser.parseFileIconNameFromNode(node)
    return iconName === undefined ? undefined : getFileTypeOfMoodleIcon(iconName)
  }

  private async addFile(node: HTMLElement, type: "file" | "url") {
    const href = parser.parseURLFromNode(node, type, this.options)
    if (href === "") return

    const section = this.getSectionName(node)
    const sectionIndex = this.getSectionIndex(section, node, href)
    const name = parser.parseFileNameFromNode(node)
    const fileTypeOfIcon = this.getFileTypeOfIcon(node)
    const resource: FileResource = {
      href,
      name,
      // The name is a title the teacher typed, while Moodle picks the icon from the real file
      fileType: fileTypeOfIcon ?? getFileTypeOfFileName(name),
      ...(type === "url" && { linksToFile: fileTypeOfIcon !== FILE_TYPES.MARKUP }),
      section,
      type,
      isNew: false,
      isUpdated: false,
      resourceIndex: this.foundResources.length + 1,
      sectionIndex,
      lastModified: await this.getLastModifiedHeader(href),
    }

    this.foundResources.push(resource)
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
    type: "pluginfile" | "media" = "pluginfile"
  ): Promise<void> {
    const selector = parser.getQuerySelector(type, this.options)

    // The script can redraw the folder during the scan, so nothing may happen between these two
    const nodes = Array.from(container.querySelectorAll<HTMLElement>(selector))
    const isMissingFiles = hasClosedSubfolder(container)

    for (const node of nodes) {
      await this.addPluginFile(node, folderName, container)
    }
    if (!isMissingFiles) {
      return
    }

    this.pageBeforeScripts ??= this.loadPageBeforeScripts()
    const completeContainer = (await this.pageBeforeScripts)?.getElementById(container.id)
    const completeNodes = completeContainer?.querySelectorAll<HTMLElement>(selector) ?? []
    for (const node of Array.from(completeNodes)) {
      await this.addPluginFile(node, folderName, container)
    }
  }

  private async addPluginFile(
    node: HTMLElement,
    folderName?: string,
    placeOnPage: HTMLElement = node
  ): Promise<void> {
    const href = parser.parseURLFromNode(node, "pluginfile", this.options)
    if (!href) {
      return
    }

    const isAlreadyListed = this.foundResources.some((resource) => resource.href === href)
    if (isAlreadyListed) {
      return
    }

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
      resourceIndex: this.foundResources.length + 1,
      sectionIndex,
      lastModified: await this.getLastModifiedHeader(href),
    }

    this.foundResources.push(resource)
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

  private async addLinkedFolder(node: HTMLElement, href: string, name: string): Promise<void> {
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
      resourceIndex: this.foundResources.length + 1,
      sectionIndex,
      lastModified: await this.getLastModifiedHeader(href),
    }

    this.foundResources.push(resource)
  }

  private async addFolder(node: HTMLElement) {
    const name = parser.parseFileNameFromNode(node)
    const href = parser.parseURLFromNode(node, "folder", this.options)
    if (href !== "") {
      await this.addLinkedFolder(node, href, name)
      return
    }

    // The folder shows its files on the course page
    const folderArchiveURL = this.getFolderArchiveURL(node)
    if (folderArchiveURL !== undefined) {
      this.folderArchiveURLByModule.set(node, folderArchiveURL)
    }
    await this.addFolderFiles(node, name)
  }

  private async addActivityNode(node: HTMLElement) {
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
      resourceIndex: this.foundActivities.length + 1,
      sectionIndex,
    }

    this.foundActivities.push(activity)
  }

  protected async detectResourcesAndActivities(options: ExtensionOptions): Promise<void> {
    this.foundResources = []
    this.foundActivities = []
    this.sections = new CourseSections()
    this.unknownLastModified = new Set()
    this.folderArchiveURLByModule.clear()

    this.options = options

    if (!this.mainHTML) {
      return
    }

    await this.addItemsOfPage(this.mainHTML)

    logger.debug(
      { resourceCount: this.foundResources.length, activityCount: this.foundActivities.length },
      "Resource and activity detection finished"
    )
  }

  protected async addItemsOfPage(mainHTML: HTMLElement): Promise<void> {
    const modules = mainHTML.querySelectorAll<HTMLElement>(MODULE_SELECTOR)
    if (modules.length > 0) {
      for (const node of Array.from(modules)) {
        const isFile = node.classList.contains("resource")
        const isFolder = node.classList.contains("folder")
        const isURL = node.classList.contains("url")
        const isSubsection = node.classList.contains("modtype_subsection")

        if (isSubsection) {
          // A subsection (Moodle 4.5) only groups other modules, which are in this list too
          continue
        }

        if (isFile) {
          await this.addFile(node, "file")
        } else if (isFolder) {
          await this.addFolder(node)
        } else if (isURL) {
          if (this.isLinkToFile(node)) {
            await this.addFile(node, "url")
          } else if (parser.parseURLFromNode(node, "activity", this.options) !== "") {
            // A link to a website is not a file but still something the course offers
            await this.addActivityNode(node)
          }
        } else {
          await this.addActivityNode(node)
        }
      }

      // Check for pluginfiles that could be anywhere on the page
      const pluginFileNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("pluginfile", this.options))
      )
      const mediaFileNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("media", this.options))
      )
      await Promise.all(pluginFileNodes.map((n) => this.addPluginFile(n)))
      await Promise.all(mediaFileNodes.map((n) => this.addPluginFile(n)))
    } else {
      // Backup solution that is a little more brute force
      const fileNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("file", this.options))
      )
      const pluginFileNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("pluginfile", this.options))
      )
      const urlFileNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("url", this.options))
      ).filter((n) => this.isLinkToFile(n))
      const mediaFileNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("media", this.options))
      )
      const folderNodes = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("folder", this.options))
      )
      const activities = Array.from(
        mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("activity", this.options))
      )

      await Promise.all(fileNodes.map((n) => this.addFile(n, "file")))
      await Promise.all(pluginFileNodes.map((n) => this.addPluginFile(n)))
      await Promise.all(urlFileNodes.map((n) => this.addFile(n, "url")))
      await Promise.all(mediaFileNodes.map((n) => this.addPluginFile(n)))
      await Promise.all(folderNodes.map((n) => this.addFolder(n)))
      await Promise.all(activities.map((n) => this.addActivityNode(n)))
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

  async scan(storage: PageStorage = chromePageStorage): Promise<void> {
    const storedPageData = await storage.getPageData(this.link)

    if (storedPageData) {
      this.isFirstScan = false
      logger.debug(storedPageData, "Page was found in local storage")
    } else {
      logger.debug(`New page detected ${this.link}`)
    }

    if (!this.mainHTML) {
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

    const { resources, activities } = await storage.trackScan(this.link, {
      items: { resources: this.foundResources, activities: this.foundActivities },
      hrefsWithUnknownDate: [...this.unknownLastModified],
      detectFileUpdates: this.options.detectFileUpdates,
    })
    this.resources = resources
    this.activities = activities
  }

  private async storeAsSeen(
    marking: Pick<SeenMarking, "seenResources" | "seenActivityHrefs">,
    storage: PageStorage
  ) {
    const items = { resources: this.resources, activities: this.activities }
    const data = await storage.markAsSeen(this.link, { ...marking, items })
    if (!data) {
      throw new Error(`No stored data for ${this.link}`)
    }
    return data
  }

  async updateStoredResources(
    downloadedResources?: Resource[],
    storage: PageStorage = chromePageStorage
  ): Promise<CourseData> {
    logger.debug(downloadedResources, "Adding resources to list of seen resources")
    return this.storeAsSeen({ seenResources: downloadedResources, seenActivityHrefs: [] }, storage)
  }

  async updateStoredActivities(storage: PageStorage = chromePageStorage): Promise<CourseData> {
    return this.storeAsSeen({ seenResources: [] }, storage)
  }

  /**
   * Shows the scanned items as they are announced by what is stored now, e.g. once a download
   * has marked what it saved. Nothing is stored and Moodle is not asked again.
   */
  async showStoredTracking(storage: PageStorage = chromePageStorage): Promise<void> {
    const stored = await storage.getPageData(this.link)
    const items = { resources: this.resources, activities: this.activities }
    const { resources, activities } = showStoredUpdates(items, stored)
    this.resources = resources
    this.activities = activities
  }

  getNumberOfUpdates(): number {
    return countUpdates(this)
  }
}

export default MoodlePage

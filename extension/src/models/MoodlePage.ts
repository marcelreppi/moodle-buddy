import {
  Activity,
  CourseData,
  ExtensionOptions,
  FileResource,
  FolderResource,
  Resource,
  SectionNumbering,
} from "types"
import * as parser from "@shared/parser"
import { getMoodleBaseURL, getURLRegex } from "@shared/regexHelpers"
import logger from "@shared/logger"
import { PageStorage, chromePageStorage } from "../tracking/pageStorage"
import {
  applyTracking,
  countUpdates,
  markActivitiesAsSeen,
  markResourcesAsSeen,
} from "../tracking/tracking"

const courseURLRegex = getURLRegex("course")

class MoodlePage {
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
  sectionIndices: Record<string, number>
  /** The number Moodle gives each section that was found, where the page states it. */
  sectionNumbers: Record<string, number>
  sectionNumbering: SectionNumbering

  /** Files whose date could not be looked up in this scan. */
  private unknownLastModified = new Set<string>()

  constructor(link: string, HTMLDocument: Document, options: ExtensionOptions) {
    this.link = link
    this.HTMLDocument = HTMLDocument
    this.mainHTML = HTMLDocument.querySelector<HTMLElement>("#region-main")
    this.options = options
    this.name = this.parseCourseName(HTMLDocument, options)
    this.shortcut = this.parseCourseShortcut(HTMLDocument, options)
    this.title = this.parsePageTitle(HTMLDocument, options)
    this.isFirstScan = true
    this.isCoursePage = !!link.match(courseURLRegex)

    this.resources = []
    this.activities = []
    this.sectionIndices = {}
    this.sectionNumbers = {}
    this.sectionNumbering = "moodle"
  }

  protected parsePageTitle(HTMLDocument: Document, options: ExtensionOptions): string {
    return parser.parsePageTitle(HTMLDocument, options)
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

  /** The position of a section among the sections in which something was found, from 1. */
  protected getSectionPosition(section: string): number {
    if (this.sectionIndices[section] === undefined) {
      this.sectionIndices[section] = Object.keys(this.sectionIndices).length
    }

    return this.sectionIndices[section] + 1
  }

  /**
   * The number of the section an item is in, as it is put into the names of downloads.
   *
   * With the numbering "moodle" it is the number Moodle gives the section plus one: Moodle
   * starts at 0 with the general section, names of downloads start at 1. With "course", and
   * wherever the page does not state the number of Moodle, it is the position of the section.
   */
  protected getSectionIndex(section: string, node: HTMLElement): number {
    const position = this.getSectionPosition(section)
    const moodleNumber = parser.parseSectionNumber(node)
    if (moodleNumber !== undefined) this.sectionNumbers[section] ??= moodleNumber

    if (this.sectionNumbering === "course") return position

    return moodleNumber === undefined ? position : moodleNumber + 1
  }

  /** Runs before the items of the page are detected. */
  protected async beforeDetection(storage: PageStorage): Promise<void> {}

  /** Runs after the items of the page were detected. */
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
      return headResponse.headers.get("last-modified") ?? undefined
    } catch (error) {
      logger.debug(`Could not look up the date of ${href}`, error)
      this.unknownLastModified.add(href)
      return undefined
    }
  }

  protected addResource(resource: Resource): void {
    this.resources.push(resource)
  }

  private async addFile(node: HTMLElement) {
    const href = parser.parseURLFromNode(node, "file", this.options)
    if (href === "") return

    const section = this.getSectionName(node)
    const sectionIndex = this.getSectionIndex(section, node)
    const resource: FileResource = {
      href,
      name: parser.parseFileNameFromNode(node),
      section,
      type: "file",
      isNew: false,
      isUpdated: false,
      resourceIndex: this.resources.length + 1,
      sectionIndex,
      lastModified: await this.getLastModifiedHeader(href),
    }

    this.addResource(resource)
  }

  private async addPluginFile(node: HTMLElement, partOfFolder = "") {
    let href = parser.parseURLFromNode(node, "pluginfile", this.options)
    if (href === "") return

    // Avoid duplicates
    const detectedURLs = this.resources.map((r) => r.href)
    if (detectedURLs.includes(href)) return

    const section = this.getSectionName(node)
    const sectionIndex = this.getSectionIndex(section, node)
    const resource: FileResource = {
      href,
      name: parser.parseFileNameFromPluginFileURL(href),
      section,
      type: "pluginfile",
      partOfFolder,
      isNew: false,
      isUpdated: false,
      resourceIndex: this.resources.length + 1,
      sectionIndex,
      lastModified: await this.getLastModifiedHeader(href),
    }

    this.addResource(resource)
  }

  /**
   * Tells whether a link activity points to a file. Moodle shows a file type icon for those.
   * Every other link leads to a website, which cannot be downloaded.
   */
  private isLinkToFile(node: HTMLElement): boolean {
    const activityIcon = node.querySelector("img.activityicon")
    return parser.isFileTypeIcon(activityIcon?.getAttribute("src"))
  }

  /** Adds a link activity that points to a file as a resource. */
  private async addURLNode(node: HTMLElement) {
    const href = parser.parseURLFromNode(node, "url", this.options)
    if (href === "") return

    const section = this.getSectionName(node)
    const sectionIndex = this.getSectionIndex(section, node)
    const resourceNode: FileResource = {
      href,
      name: parser.parseFileNameFromNode(node),
      section,
      type: "url",
      isNew: false,
      isUpdated: false,
      resourceIndex: this.resources.length + 1,
      sectionIndex,
      lastModified: await this.getLastModifiedHeader(href),
    }

    this.addResource(resourceNode)
  }

  private async addFolder(node: HTMLElement) {
    const href = parser.parseURLFromNode(node, "folder", this.options)

    const section = this.getSectionName(node)
    const sectionIndex = this.getSectionIndex(section, node)
    const resource: FolderResource = {
      href,
      name: parser.parseFileNameFromNode(node),
      section,
      type: "folder",
      isInline: false,
      isNew: false,
      isUpdated: false,
      resourceIndex: this.resources.length + 1,
      sectionIndex,
    }

    if (resource.href === "") {
      // Folder could be displayed inline
      const downloadButtonVisible = parser.getDownloadButton(node) !== null
      const { downloadFolderAsZip } = this.options

      if (downloadFolderAsZip && downloadButtonVisible) {
        const downloadIdTag = parser.getDownloadIdTag(node)
        if (downloadIdTag === null) return

        const baseURL = getMoodleBaseURL(this.link)
        const downloadId = downloadIdTag.getAttribute("value")
        const downloadURL = `${baseURL}/mod/folder/download_folder.php?id=${downloadId}`

        resource.href = downloadURL
        resource.isInline = true
      } else {
        // Not downloading via button as ZIP
        // Download folder as individual pluginfiles
        // Look for any pluginfiles
        const folderFiles = node.querySelectorAll<HTMLElement>(
          parser.getQuerySelector("pluginfile", this.options)
        )
        for (const pluginFile of Array.from(folderFiles)) {
          await this.addPluginFile(pluginFile, resource.name)
        }
        return
      }
    }

    if (resource.href !== "") {
      resource.lastModified = await this.getLastModifiedHeader(resource.href)
    }

    this.addResource(resource)
  }

  private async addActivityNode(node: HTMLElement) {
    if (!this.isCoursePage) {
      return
    }

    const section = this.getSectionName(node)
    const sectionIndex = this.getSectionIndex(section, node)
    const href = parser.parseURLFromNode(node, "activity", this.options)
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

    this.addActivity(activity)
  }

  protected addActivity(activity: Activity) {
    this.activities.push(activity)
  }

  protected async detectResourcesAndActivities(options: ExtensionOptions): Promise<void> {
    this.resources = []
    this.activities = []
    this.sectionIndices = {}
    this.sectionNumbers = {}
    this.unknownLastModified = new Set()

    this.options = options

    if (!this.mainHTML) {
      return
    }

    const modules = this.mainHTML.querySelectorAll<HTMLElement>("li[id^='module-']")
    if (modules && modules.length !== 0) {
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
          await this.addFile(node)
        } else if (isFolder) {
          await this.addFolder(node)
        } else if (isURL) {
          if (this.isLinkToFile(node)) {
            await this.addURLNode(node)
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
        this.mainHTML.querySelectorAll<HTMLElement>(
          parser.getQuerySelector("pluginfile", this.options)
        )
      )
      const mediaFileNodes = Array.from(
        this.mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("media", this.options))
      )
      await Promise.all(pluginFileNodes.map((n) => this.addPluginFile(n)))
      await Promise.all(mediaFileNodes.map((n) => this.addPluginFile(n)))
    } else {
      // Backup solution that is a little more brute force
      const fileNodes = Array.from(
        this.mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("file", this.options))
      )
      const pluginFileNodes = Array.from(
        this.mainHTML.querySelectorAll<HTMLElement>(
          parser.getQuerySelector("pluginfile", this.options)
        )
      )
      const urlFileNodes = Array.from(
        this.mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("url", this.options))
      ).filter((n) => this.isLinkToFile(n))
      const mediaFileNodes = Array.from(
        this.mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("media", this.options))
      )
      const folderNodes = Array.from(
        this.mainHTML.querySelectorAll<HTMLElement>(parser.getQuerySelector("folder", this.options))
      )
      const activities = Array.from(
        this.mainHTML.querySelectorAll<HTMLElement>(
          parser.getQuerySelector("activity", this.options)
        )
      )

      await Promise.all(fileNodes.map((n) => this.addFile(n)))
      await Promise.all(pluginFileNodes.map((n) => this.addPluginFile(n)))
      await Promise.all(urlFileNodes.map((n) => this.addURLNode(n)))
      await Promise.all(mediaFileNodes.map((n) => this.addPluginFile(n)))
      await Promise.all(folderNodes.map((n) => this.addFolder(n)))
      await Promise.all(activities.map((n) => this.addActivityNode(n)))
    }

    logger.debug("Resource and activity detection finished", { course: this })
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
    await this.beforeDetection(storage)
    await this.detectResourcesAndActivities(await storage.getOptions())
    await this.afterDetection(storage)

    // A file whose date could not be looked up this time is not reported as updated: it keeps
    // the date that is known from earlier scans.
    for (const resource of this.resources) {
      if (this.unknownLastModified.has(resource.href)) {
        resource.lastModified = storedPageData?.lastModifiedHeaders?.[resource.href]
      }
    }

    const { resources, activities, data } = applyTracking(this, storedPageData, this.options)
    this.resources = resources
    this.activities = activities

    logger.debug(`Storing page data in local storage for ${this.link}`, { data })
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

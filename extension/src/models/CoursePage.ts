import { CourseContext, ExtensionOptions } from "types"
import * as parser from "@shared/parser"
import { getMoodleBaseURL } from "@shared/regexHelpers"
import logger from "@shared/logger"
import { PageStorage } from "../tracking/pageStorage"
import MoodlePage, { MODULE_SELECTOR } from "./MoodlePage"

const TILES_CONTAINER_ID = "moodle-buddy-tiles-content"
const TILES_CONTAINER_SELECTOR = `[id="${TILES_CONTAINER_ID}"]`
const TILE_SECTION_ID_PREFIX = "section-"
const LIVE_SECTION_SELECTOR = "[data-sectionid]"
const LIVE_SECTION_ID_ATTRIBUTE = "data-sectionid"
const LIVE_SECTION_CONTENT_SELECTOR = `${MODULE_SELECTOR}, a[href*="pluginfile.php"], img[src*="pluginfile.php"], source[src*="pluginfile.php"]`
const SUBSECTION_CLASS = "modtype_subsection"

function parseHTMLNodes(html: string): ChildNode[] {
  const page = `<!DOCTYPE html><html><body>${html}</body></html>`
  const { body } = new DOMParser().parseFromString(page, "text/html")
  return Array.from(body.childNodes)
}

class CoursePage extends MoodlePage {
  readonly pageType = "course"
  isTilesFormat: boolean
  private readonly ignoredTileElements = new Set<HTMLElement>()

  constructor(link: string, HTMLDocument: Document, options: ExtensionOptions) {
    super(link, HTMLDocument, options)

    this.isTilesFormat = parser.isCourseTilesFormat(HTMLDocument)
  }

  protected async detectResourcesAndActivities(options: ExtensionOptions): Promise<void> {
    if (this.isTilesFormat) {
      await this.processTiles()
    }

    await super.detectResourcesAndActivities(options)
  }

  protected async afterDetection(storage: PageStorage): Promise<void> {
    try {
      await storage.setCourseContext(this.link, this.sections.getCourseContext())
    } catch (error) {
      logger.debug({ error }, `Could not store the course context of ${this.link}`)
    }
  }

  // Unlike scan(), this stores nothing and marks nothing as seen
  async readCourseContext(): Promise<CourseContext | undefined> {
    if (!this.mainHTML) {
      return undefined
    }

    const optionsWithoutFileRequests = { ...this.options, detectFileUpdates: false }
    await this.detectResourcesAndActivities(optionsWithoutFileRequests)
    return this.sections.getCourseContext()
  }

  protected override isIgnoredElement(node: HTMLElement): boolean {
    if (this.ignoredTileElements.size === 0) {
      return false
    }

    let current: HTMLElement | null = node
    while (current !== null) {
      if (this.ignoredTileElements.has(current)) {
        return true
      }
      current = current.parentElement
    }
    return false
  }

  private async processTiles(): Promise<void> {
    this.ignoredTileElements.clear()
    if (!this.mainHTML) {
      return
    }

    const tiles = Array.from(this.mainHTML.querySelectorAll<HTMLElement>("a.tile-link"))
    if (tiles.length === 0) {
      for (const existingContainer of Array.from(
        this.mainHTML.querySelectorAll<HTMLElement>(TILES_CONTAINER_SELECTOR)
      )) {
        existingContainer.remove()
      }
      return
    }

    logger.debug(`Processing ${tiles.length} tiles for dynamic content via AJAX`)

    const sesskey = this.getSesskey()
    const contextId = this.getContextId()

    if (!sesskey || !contextId) {
      logger.warn("Could not find sesskey or contextid, falling back to visual clicks")
      for (const tile of tiles) {
        tile.click()
        await this.sleep(500)
      }
      this.collectIgnoredTileElements()
      return
    }

    const uniqueTiles: Array<{ tile: HTMLElement; sectionId: string }> = []
    const requestedSectionIds = new Set<string>()
    for (const tile of tiles) {
      const sectionId = this.getTileSectionId(tile)
      if (sectionId && !requestedSectionIds.has(sectionId)) {
        requestedSectionIds.add(sectionId)
        uniqueTiles.push({ tile, sectionId })
      }
    }

    // A tile that cannot be read must never fail the scan of the whole course
    const fetchedBySectionId = new Map<string, HTMLDivElement | null>()
    await Promise.all(
      uniqueTiles.map(async ({ tile, sectionId }) => {
        try {
          const content = await this.fetchTileContent(sectionId, sesskey, contextId)
          if (content === undefined) {
            return
          }

          const wrapperId = `${TILE_SECTION_ID_PREFIX}${sectionId}`
          if (content === "") {
            fetchedBySectionId.set(wrapperId, null)
            return
          }

          const wrapper = this.HTMLDocument.createElement("div")
          wrapper.id = wrapperId
          const tileContainer = tile.closest(".tile") || tile
          const titleElement = tileContainer.querySelector("h3")
          const title =
            titleElement?.textContent?.trim() || tile.textContent?.trim() || `Section ${sectionId}`
          wrapper.setAttribute("aria-label", title)
          wrapper.append(...parseHTMLNodes(content))
          fetchedBySectionId.set(wrapperId, wrapper)
        } catch (error) {
          logger.error(error, "Failed to fetch tile content")
        }
      })
    )

    const existingContainers = Array.from(
      this.mainHTML.querySelectorAll<HTMLElement>(TILES_CONTAINER_SELECTOR)
    )
    if (fetchedBySectionId.size > 0 || existingContainers.length > 0) {
      const existingWrappersBySectionId = new Map<string, HTMLElement>()
      for (const container of existingContainers) {
        for (const sectionWrapper of this.getDirectTileSectionWrappers(container)) {
          if (!existingWrappersBySectionId.has(sectionWrapper.id)) {
            existingWrappersBySectionId.set(sectionWrapper.id, sectionWrapper)
          }
        }
      }

      const nextWrappers: HTMLElement[] = []
      for (const { sectionId } of uniqueTiles) {
        const wrapperId = `${TILE_SECTION_ID_PREFIX}${sectionId}`
        if (fetchedBySectionId.has(wrapperId)) {
          const fetchedWrapper = fetchedBySectionId.get(wrapperId)
          if (fetchedWrapper) {
            nextWrappers.push(fetchedWrapper)
          }
          continue
        }

        const cachedWrapper = existingWrappersBySectionId.get(wrapperId)
        if (cachedWrapper) {
          this.syncStaleTileWrapperWithLiveDOM(cachedWrapper, sectionId)
          nextWrappers.push(cachedWrapper)
        }
      }

      for (const existingContainer of existingContainers) {
        existingContainer.remove()
      }

      if (nextWrappers.length > 0) {
        // Create a hidden container for the fetched content so scanner can find modules
        const hiddenContainer = this.HTMLDocument.createElement("div")
        hiddenContainer.id = TILES_CONTAINER_ID
        hiddenContainer.style.display = "none"
        for (const wrapper of nextWrappers) {
          hiddenContainer.appendChild(wrapper)
        }
        this.mainHTML.appendChild(hiddenContainer)
      }
    }

    this.collectIgnoredTileElements()
    logger.debug("All tiles fetched and injected into hidden container")
  }

  private getDirectTileSectionWrappers(container: HTMLElement): HTMLElement[] {
    return Array.from(container.children).filter(
      (child): child is HTMLElement =>
        child.tagName.toUpperCase() === "DIV" && child.id.startsWith(TILE_SECTION_ID_PREFIX)
    )
  }

  private syncStaleTileWrapperWithLiveDOM(wrapper: HTMLElement, sectionId: string): void {
    if (!this.mainHTML) {
      return
    }

    const liveSection = Array.from(
      this.mainHTML.querySelectorAll<HTMLElement>(`[${LIVE_SECTION_ID_ATTRIBUTE}="${sectionId}"]`)
    ).find((section) => section.closest(TILES_CONTAINER_SELECTOR) === null)

    if (liveSection && liveSection.querySelector(LIVE_SECTION_CONTENT_SELECTOR) !== null) {
      wrapper.replaceChildren(
        ...Array.from(liveSection.childNodes).map((child) => child.cloneNode(true))
      )
      return
    }

    const liveModulesById = new Map<string, HTMLElement>()
    for (const moduleNode of Array.from(
      this.mainHTML.querySelectorAll<HTMLElement>(MODULE_SELECTOR)
    )) {
      const isInsideTilesContainer = moduleNode.closest(TILES_CONTAINER_SELECTOR) !== null
      if (!isInsideTilesContainer && moduleNode.id) {
        liveModulesById.set(moduleNode.id, moduleNode)
      }
    }

    for (const cachedModule of Array.from(wrapper.querySelectorAll<HTMLElement>(MODULE_SELECTOR))) {
      if (cachedModule.classList.contains(SUBSECTION_CLASS)) {
        continue
      }
      const liveModule = liveModulesById.get(cachedModule.id)
      if (liveModule) {
        cachedModule.replaceWith(liveModule.cloneNode(true))
      }
    }
  }

  private collectIgnoredTileElements(): void {
    if (!this.mainHTML) {
      return
    }

    const containers = Array.from(
      this.mainHTML.querySelectorAll<HTMLElement>(TILES_CONTAINER_SELECTOR)
    )
    if (containers.length === 0) {
      return
    }

    const seenSectionIds = new Set<string>()
    const seenInjectedSectionNumericIds = new Set<string>()
    const seenInjectedModuleIds = new Set<string>()
    const seenInjectedSubsectionIds = new Set<string>()

    for (const container of containers) {
      for (const sectionWrapper of this.getDirectTileSectionWrappers(container)) {
        const sectionId = sectionWrapper.id
        if (seenSectionIds.has(sectionId)) {
          this.ignoredTileElements.add(sectionWrapper)
          continue
        }
        seenSectionIds.add(sectionId)
        seenInjectedSectionNumericIds.add(sectionId.slice(TILE_SECTION_ID_PREFIX.length))

        for (const moduleNode of Array.from(
          sectionWrapper.querySelectorAll<HTMLElement>(MODULE_SELECTOR)
        )) {
          const moduleId = moduleNode.id
          if (!moduleId) {
            continue
          }
          const isSubsection = moduleNode.classList.contains(SUBSECTION_CLASS)
          if (isSubsection) {
            if (seenInjectedSubsectionIds.has(moduleId)) {
              this.ignoreDuplicateContainer(moduleNode, seenInjectedModuleIds)
            } else {
              seenInjectedSubsectionIds.add(moduleId)
            }
            continue
          }
          if (seenInjectedModuleIds.has(moduleId)) {
            this.ignoredTileElements.add(moduleNode)
          } else {
            seenInjectedModuleIds.add(moduleId)
          }
        }
      }
    }

    // Suppress live expanded tile sections (including summaries) when the injected copy is present
    for (const liveSection of Array.from(
      this.mainHTML.querySelectorAll<HTMLElement>(LIVE_SECTION_SELECTOR)
    )) {
      const isInsideTilesContainer = liveSection.closest(TILES_CONTAINER_SELECTOR) !== null
      const liveSectionId = liveSection.getAttribute(LIVE_SECTION_ID_ATTRIBUTE)
      if (
        isInsideTilesContainer ||
        !liveSectionId ||
        !seenInjectedSectionNumericIds.has(liveSectionId)
      ) {
        continue
      }
      this.ignoreDuplicateContainer(liveSection, seenInjectedModuleIds)
    }

    // Prefer the deterministically ordered injected tile copies over live duplicates outside the container
    for (const moduleNode of Array.from(
      this.mainHTML.querySelectorAll<HTMLElement>(MODULE_SELECTOR)
    )) {
      const isInsideTilesContainer = moduleNode.closest(TILES_CONTAINER_SELECTOR) !== null
      const moduleId = moduleNode.id
      if (isInsideTilesContainer || !moduleId || this.isIgnoredElement(moduleNode)) {
        continue
      }

      const isSubsection = moduleNode.classList.contains(SUBSECTION_CLASS)
      if (isSubsection) {
        if (seenInjectedSubsectionIds.has(moduleId)) {
          this.ignoreDuplicateContainer(moduleNode, seenInjectedModuleIds)
        }
        continue
      }
      if (seenInjectedModuleIds.has(moduleId)) {
        this.ignoredTileElements.add(moduleNode)
      }
    }
  }

  private ignoreDuplicateContainer(containerNode: HTMLElement, knownModuleIds: Set<string>): void {
    const childModules = Array.from(
      containerNode.querySelectorAll<HTMLElement>(MODULE_SELECTOR)
    ).filter((child) => !child.classList.contains(SUBSECTION_CLASS))
    const uniqueChildModules = childModules.filter((child) => !knownModuleIds.has(child.id))

    if (uniqueChildModules.length === 0) {
      this.ignoredTileElements.add(containerNode)
      return
    }

    // Keep unique descendant modules while suppressing duplicate children and duplicate summary content
    for (const child of childModules) {
      if (knownModuleIds.has(child.id)) {
        this.ignoredTileElements.add(child)
      }
    }
    for (const element of Array.from(containerNode.querySelectorAll<HTMLElement>("*"))) {
      const isWithinUniqueModule = uniqueChildModules.some(
        (uniqueModule) => uniqueModule === element || uniqueModule.contains(element)
      )
      const containsUniqueModule = uniqueChildModules.some((uniqueModule) =>
        element.contains(uniqueModule)
      )
      if (!isWithinUniqueModule && !containsUniqueModule) {
        this.ignoredTileElements.add(element)
      }
    }
  }

  /**
   * Returns the id of the section behind a tile, or undefined when the tile cannot be opened.
   *
   * Tiles link to their section either as /course/section.php?id=<section id> or as
   * /course/view.php?id=<course id>&section=<section number>. Only the first form carries the
   * section id in the link, so the id that the tile itself declares is preferred.
   * Tiles the user has no access to are not links at all.
   */
  private getTileSectionId(tile: HTMLElement): string | undefined {
    const href = tile.getAttribute("href")
    if (!href) return undefined

    const isId = (value: string | null | undefined): value is string => /^\d+$/.test(value ?? "")

    const declaredSectionId = tile.closest(".tile")?.getAttribute("data-true-sectionid")
    if (isId(declaredSectionId)) return declaredSectionId

    let url: URL
    try {
      url = new URL(href, this.link)
    } catch {
      return undefined
    }

    const sectionIdParam = url.searchParams.get("sectionid")
    if (isId(sectionIdParam)) return sectionIdParam

    const idParam = url.searchParams.get("id")
    if (url.pathname.endsWith("/course/section.php") && isId(idParam)) return idParam

    return undefined
  }

  private getInlineScriptContent(): string {
    // Query the script elements directly because not every DOM offers document.scripts
    return Array.from(this.HTMLDocument.querySelectorAll("script"))
      .map((script) => script.textContent)
      .join(" ")
  }

  private getSesskey(): string | undefined {
    const match = this.getInlineScriptContent().match(/"sesskey":"([^"]+)"/)
    if (match) return match[1]

    const logoutLink = this.HTMLDocument.querySelector('a[href*="login/logout.php?sesskey="]')
    const logoutMatch = logoutLink?.getAttribute("href")?.match(/[?&]sesskey=([^&#]+)/)
    if (logoutMatch) return logoutMatch[1]

    return undefined
  }

  private getContextId(): string | undefined {
    const match = this.getInlineScriptContent().match(/"contextid":(\d+)/)
    if (match) return match[1]

    const bodyClass = this.HTMLDocument.body?.getAttribute("class") ?? ""
    const contextMatch = bodyClass.match(/context-(\d+)/)
    if (contextMatch) return contextMatch[1]

    return undefined
  }

  private async fetchTileContent(
    sectionId: string,
    sesskey: string,
    contextId: string
  ): Promise<string | undefined> {
    const baseURL = getMoodleBaseURL(this.link)
    const url = `${baseURL}/lib/ajax/service.php?sesskey=${sesskey}&info=core_get_fragment`

    const payload = [
      {
        index: 0,
        methodname: "core_get_fragment",
        args: {
          component: "format_tiles",
          callback: "get_cm_list",
          contextid: parseInt(contextId),
          args: [
            {
              name: "sectionid",
              value: parseInt(sectionId),
            },
          ],
        },
      },
    ]

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) return undefined

    const data = await response.json()
    const html = data[0]?.data?.html
    return typeof html === "string" ? html : undefined
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }
}

export default CoursePage

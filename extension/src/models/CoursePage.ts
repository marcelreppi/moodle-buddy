import { CourseContext, ExtensionOptions, Resource } from "types"
import * as parser from "@shared/parser"
import { getMoodleBaseURL } from "@shared/regexHelpers"
import logger from "@shared/logger"
import { PageStorage } from "../tracking/pageStorage"
import MoodlePage from "./MoodlePage"

function parseHTMLNodes(html: string): ChildNode[] {
  const page = `<!DOCTYPE html><html><body>${html}</body></html>`
  const { body } = new DOMParser().parseFromString(page, "text/html")
  return Array.from(body.childNodes)
}

class CoursePage extends MoodlePage {
  readonly pageType = "course"
  isTilesFormat: boolean

  constructor(link: string, HTMLDocument: Document, options: ExtensionOptions) {
    super(link, HTMLDocument, options)

    this.isTilesFormat = parser.isCourseTilesFormat(HTMLDocument)
  }

  protected async detectResourcesAndActivities(options: ExtensionOptions): Promise<void> {
    if (this.isTilesFormat) {
      await this.processTiles()
    }

    await super.detectResourcesAndActivities(options)

    if (this.isTilesFormat) {
      // Deduplicate resources before saving, as injected tile fragments might be matched
      // multiple times across different fallback queries (e.g file vs pluginfile nodes)
      const uniqueResourcesMap = new Map<string, Resource>()
      for (const resource of this.resources) {
        if (!uniqueResourcesMap.has(resource.href)) {
          uniqueResourcesMap.set(resource.href, resource)
        }
      }
      this.resources = Array.from(uniqueResourcesMap.values())
    }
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

  private async processTiles(): Promise<void> {
    if (!this.mainHTML) {
      return
    }

    const tiles = Array.from(this.mainHTML.querySelectorAll<HTMLElement>("a.tile-link"))
    if (tiles.length === 0) return

    logger.debug(`Processing ${tiles.length} tiles for dynamic content via AJAX`)

    const sesskey = this.getSesskey()
    const contextId = this.getContextId()

    if (!sesskey || !contextId) {
      logger.warn("Could not find sesskey or contextid, falling back to visual clicks")
      for (const tile of tiles) {
        tile.click()
        await this.sleep(500)
      }
      return
    }

    // Create a hidden container for the fetched content so scanner can find modules
    const hiddenContainer = this.HTMLDocument.createElement("div")
    hiddenContainer.id = "moodle-buddy-tiles-content"
    hiddenContainer.style.display = "none"
    this.mainHTML.appendChild(hiddenContainer)

    // A tile that cannot be read must never fail the scan of the whole course
    const fetchPromises = tiles.map(async (tile) => {
      try {
        const sectionId = this.getTileSectionId(tile)
        if (!sectionId) return

        const content = await this.fetchTileContent(sectionId, sesskey, contextId)
        if (content) {
          const wrapper = this.HTMLDocument.createElement("div")
          wrapper.id = `section-${sectionId}`
          const tileContainer = tile.closest(".tile") || tile
          const titleElement = tileContainer.querySelector("h3")
          const title =
            titleElement?.textContent?.trim() || tile.textContent?.trim() || `Section ${sectionId}`
          wrapper.setAttribute("aria-label", title)
          wrapper.append(...parseHTMLNodes(content))
          hiddenContainer.appendChild(wrapper)
        }
      } catch (error) {
        logger.error(error, "Failed to fetch tile content")
      }
    })

    await Promise.all(fetchPromises)
    logger.debug("All tiles fetched and injected into hidden container")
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
    // Try to get from M.cfg or from a logout link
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

    // Fallback: look for body classes or other indicators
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
    return data[0]?.data?.html
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }
}

export default CoursePage

import { ExtensionOptions } from "types"
import * as parser from "@shared/parser"
import CoursePage from "./CoursePage"

class SectionPage extends CoursePage {
  protected parseCourseName(HTMLDocument: Document, options: ExtensionOptions): string {
    const navbarName = parser.parseCourseNameFromNavBar(HTMLDocument, options)
    if (navbarName !== "Unknown Course") return navbarName

    return parser.parseCourseNameFromCoursePage(HTMLDocument, options)
  }

  protected parseCourseShortcut(HTMLDocument: Document, options: ExtensionOptions): string {
    if (!options.customSelectorCourseShortcut) {
      const sectionBreadcrumb = HTMLDocument.querySelector(
        "#page-navbar [data-section-name-for], #page-navbar .breadcrumb-item:last-child, #region-main [data-section-name-for], #region-main .nav-link.active[title]"
      )
      const sectionName =
        sectionBreadcrumb?.getAttribute("title")?.trim() ?? sectionBreadcrumb?.textContent?.trim()
      if (sectionName) return sectionName
    }

    return parser.parseCourseShortcutFromNavBar(HTMLDocument, options)
  }

  /**
   * The title of the section an item is in. Unlike on a course page, the heading of a section
   * is not inside the section since Moodle 4.4, and the first heading inside it can be the one
   * of a subsection.
   */
  protected getSectionName(node: HTMLElement): string {
    if (!this.options.customSelectorSectionName) {
      const declaredName = parser.parseDeclaredSectionName(node, this.HTMLDocument)
      if (declaredName) return declaredName
    }

    const sectionName = super.getSectionName(node)

    // Moodle 4.4 does not print the section title on course/view.php?id=1&section=2. Items
    // keep the course name there, which is what every section page reported before.
    return sectionName === "Unknown Section" ? this.name : sectionName
  }

  /**
   * The number Moodle gives the section an item is in.
   *
   * A section page can show more than one section: the general section above the selected one
   * (before Moodle 4.4) and the subsections inside the selected one (since Moodle 4.5).
   */
  protected getSectionIndex(section: string, node: HTMLElement): number {
    const sectionSelector = "li[id^='section-']"
    const sectionNode =
      node.closest<HTMLElement>(sectionSelector) ??
      this.HTMLDocument.querySelector<HTMLElement>(sectionSelector)
    if (!sectionNode) return -1

    const sectionId = sectionNode.id.split("-").pop()
    if (!sectionId) return -1

    return parseInt(sectionId, 10)
  }
}

export default SectionPage

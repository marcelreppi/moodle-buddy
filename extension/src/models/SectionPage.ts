import { ExtensionOptions } from "types"
import * as parser from "@shared/parser"
import { getSectionIndexOfMoodleNumber } from "@shared/sectionNumbering"
import CoursePage from "./CoursePage"

class SectionPage extends CoursePage {
  protected parseCourseName(HTMLDocument: Document, options: ExtensionOptions): string {
    const navbarName = parser.parseCourseNameFromNavBar(HTMLDocument, options)
    if (navbarName !== "Unknown Course") return navbarName

    return parser.parseCourseNameFromCoursePage(HTMLDocument, options)
  }

  protected parseCourseShortcut(HTMLDocument: Document, options: ExtensionOptions): string {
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
   * A section page can show more than one section: the general section above the selected one
   * (before Moodle 4.4) and the subsections inside the selected one (since Moodle 4.5).
   */
  protected getSectionIndex(section: string, node: HTMLElement): number {
    const sectionNode =
      node.closest<HTMLElement>(parser.SECTION_SELECTOR) ??
      this.HTMLDocument.querySelector<HTMLElement>(parser.SECTION_SELECTOR)
    const moodleNumber = sectionNode ? parser.parseSectionNumber(sectionNode) : undefined

    if (moodleNumber === undefined) {
      return this.getSectionPosition(section)
    }
    return getSectionIndexOfMoodleNumber(moodleNumber)
  }
}

export default SectionPage

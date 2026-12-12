import { ExtensionOptions } from "types"
import * as parser from "@shared/parser"
import CoursePage from "./CoursePage"

class SectionPage extends CoursePage {
  protected parseCourseName(HTMLDocument: Document, options: ExtensionOptions): string {
    const navbarName = parser.parseCourseNameFromNavBar(HTMLDocument, options)
    if (navbarName !== "Unknown Course") return navbarName

    return parser.parseCourseNameFromCoursePage(HTMLDocument, options)
  }

  /**
   * The short name of the course is only known from the breadcrumb link to the course. A
   * section page prints nothing else that could stand in for it: the last breadcrumb and the
   * active tab name the section, not the course.
   */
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
   * The number of the section an item is in.
   *
   * A section page can show more than one section: the general section above the selected one
   * (before Moodle 4.4) and the subsections inside the selected one (since Moodle 4.5). A page
   * that does not put its items into a section element still has one for the selected section.
   *
   * The number is the one Moodle gives the section plus one, in both numberings. With the
   * numbering "course" it stands in for the position the section has on the course page, which
   * this page does not know: the two are the same whenever all sections before this one have
   * content, because the course page counts from 1, starting with the general section.
   */
  protected getSectionIndex(section: string, node: HTMLElement): number {
    const sectionSelector = "li[id^='section-']"
    const sectionNode =
      node.closest<HTMLElement>(sectionSelector) ??
      this.HTMLDocument.querySelector<HTMLElement>(sectionSelector)
    const moodleNumber = sectionNode ? parser.parseSectionNumber(sectionNode) : undefined

    return moodleNumber === undefined ? this.getSectionPosition(section) : moodleNumber + 1
  }
}

export default SectionPage

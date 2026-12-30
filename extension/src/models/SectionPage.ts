import { CourseContext, ExtensionOptions } from "types"
import * as parser from "@shared/parser"
import { SECTION_NUMBERING, getSectionIndexOfMoodleNumber } from "@shared/sectionNumbering"
import { getPositionInCourse, resolveCourseContext } from "../course-context/courseContext"
import { loadCourseContext } from "../course-context/loadCourseContext"
import { PageStorage } from "../tracking/pageStorage"
import CoursePage from "./CoursePage"

class SectionPage extends CoursePage {
  private courseContext: CourseContext | undefined

  protected async beforeDetection(storage: PageStorage): Promise<void> {
    this.courseContext = undefined

    const needsPositionsOfCoursePage = this.sectionNumbering === SECTION_NUMBERING.COURSE
    if (!needsPositionsOfCoursePage) {
      return
    }

    this.courseContext = await resolveCourseContext(
      parser.parseCourseLinkFromPage(this.HTMLDocument, this.link),
      storage,
      (courseLink) => loadCourseContext(courseLink, storage, this.options)
    )
  }

  // The context of a course is what its course page shows, not what one of its sections shows
  protected async afterDetection(): Promise<void> {}

  protected parseCourseName(HTMLDocument: Document, options: ExtensionOptions): string {
    const navbarName = parser.parseCourseNameFromNavBar(HTMLDocument, options)
    if (navbarName !== parser.UNKNOWN_COURSE_NAME) return navbarName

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

    if (sectionName !== parser.UNKNOWN_SECTION_NAME) return sectionName

    // Moodle 4.4 prints the section title on course/view.php?id=1&section=2 only in the
    // document title. Where it cannot be read from there, items keep the course name, which
    // is what every section page reported before.
    const sectionNameFromDocumentTitle = parser.parseSectionNameFromDocumentTitle(
      node,
      this.HTMLDocument,
      this.link,
      this.name
    )
    return sectionNameFromDocumentTitle || this.name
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

    const positionInCourse =
      this.courseContext && getPositionInCourse(this.courseContext, { name: section, moodleNumber })
    if (positionInCourse !== undefined) {
      return positionInCourse
    }
    if (moodleNumber === undefined) {
      return this.sections.getPosition(section)
    }
    return getSectionIndexOfMoodleNumber(moodleNumber)
  }
}

export default SectionPage

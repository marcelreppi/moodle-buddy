import { CourseContext, ExtensionOptions, SectionOfModule, SupportedPage } from "types"
import * as parser from "@shared/parser"
import { SECTION_NUMBERING, getSectionIndexOfMoodleNumber } from "@shared/sectionNumbering"
import { getPositionInCourse, resolveCourseContext } from "../course-context/courseContext"
import { loadCourseContext } from "../course-context/loadCourseContext"
import { PageStorage } from "../tracking/pageStorage"
import MoodlePage from "./MoodlePage"

class ActivityPage extends MoodlePage {
  readonly pageType: SupportedPage = "activity"
  private sectionOfActivity?: SectionOfModule
  private sectionIndexOfActivity?: number

  protected parseCourseName(HTMLDocument: Document, options: ExtensionOptions): string {
    const navbarName = parser.parseCourseNameFromNavBar(HTMLDocument, options)
    if (navbarName !== parser.UNKNOWN_COURSE_NAME) {
      return navbarName
    }

    const headingOfCourse = parser.parseCourseHeadingOfActivityPage(HTMLDocument)
    if (headingOfCourse !== undefined) {
      return headingOfCourse
    }

    const navbarShortcut = parser.parseCourseShortcutFromNavBar(HTMLDocument, options)
    if (navbarShortcut !== parser.UNKNOWN_COURSE_SHORTCUT) {
      return navbarShortcut
    }

    return parser.parseCourseNameFromCoursePage(HTMLDocument, options)
  }

  protected parseCourseShortcut(HTMLDocument: Document, options: ExtensionOptions): string {
    return parser.parseCourseShortcutFromNavBar(HTMLDocument, options)
  }

  // An activity page does not say which section its activity is in. The course page does.
  protected async beforeDetection(storage: PageStorage): Promise<void> {
    this.sectionOfActivity = undefined
    this.sectionIndexOfActivity = undefined

    const context = await resolveCourseContext(
      parser.parseCourseLinkFromPage(this.HTMLDocument, this.link),
      storage,
      (courseLink) => loadCourseContext(courseLink, storage, this.options)
    )
    const moduleKey = parser.getModuleKey(this.link)
    if (!context || !moduleKey) {
      return
    }

    const section = context.sectionByModuleKey[moduleKey]
    if (!section) return

    this.sectionOfActivity = section
    this.sectionIndexOfActivity = this.getSectionIndexInCourse(context, section)
  }

  private getSectionIndexInCourse(
    context: CourseContext,
    section: SectionOfModule
  ): number | undefined {
    const usesMoodleNumbering = this.sectionNumbering === SECTION_NUMBERING.MOODLE
    if (usesMoodleNumbering && section.moodleNumber !== undefined) {
      return getSectionIndexOfMoodleNumber(section.moodleNumber)
    }
    return getPositionInCourse(context, section)
  }

  protected getSectionName(node: HTMLElement): string {
    return this.sectionOfActivity?.name ?? super.getSectionName(node)
  }

  protected getSectionIndex(section: string, node: HTMLElement, href: string): number {
    return this.sectionIndexOfActivity ?? super.getSectionIndex(section, node, href)
  }
}

export default ActivityPage

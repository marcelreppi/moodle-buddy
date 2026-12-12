import { CourseContext, ExtensionOptions } from "types"
import * as parser from "@shared/parser"
import { getSectionIndexFromContext, resolveCourseContext } from "../course-context/courseContext"
import { loadCourseContext } from "../course-context/loadCourseContext"
import { PageStorage } from "../tracking/pageStorage"
import MoodlePage from "./MoodlePage"

class ActivityPage extends MoodlePage {
  private courseContext: CourseContext | undefined

  constructor(link: string, HTMLDocument: Document, options: ExtensionOptions) {
    super(link, HTMLDocument, options)
  }

  protected parseCourseName(HTMLDocument: Document, options: ExtensionOptions): string {
    return parser.parseCourseNameFromNavBar(HTMLDocument, options)
  }

  protected parseCourseShortcut(HTMLDocument: Document, options: ExtensionOptions): string {
    return parser.parseCourseShortcutFromNavBar(HTMLDocument, options)
  }

  /**
   * An activity page does not say which section of the course the activity is in. The course
   * page does, so its context is looked up, and loaded when it is not known yet.
   */
  protected async beforeDetection(storage: PageStorage): Promise<void> {
    this.courseContext = await resolveCourseContext(
      parser.parseCourseLinkFromPage(this.HTMLDocument, this.link),
      storage,
      (courseLink) => loadCourseContext(courseLink, storage, this.options)
    )
  }

  /** The section the course page lists this activity in, if it is known. */
  private getSectionOfActivity(): string | undefined {
    const moduleKey = parser.getModuleKey(this.link)
    return moduleKey ? this.courseContext?.modules[moduleKey] : undefined
  }

  protected getSectionName(node: HTMLElement): string {
    return this.getSectionOfActivity() ?? super.getSectionName(node)
  }

  protected getSectionIndex(section: string, node: HTMLElement): number {
    return (
      getSectionIndexFromContext(
        this.courseContext,
        this.getSectionOfActivity(),
        this.sectionNumbering
      ) ?? super.getSectionIndex(section, node)
    )
  }
}

export default ActivityPage

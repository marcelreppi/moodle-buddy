import { CourseContext, SectionOfModule } from "types"
import { getModuleKey } from "@shared/parser"
import logger from "@shared/logger"
import { PageStorage } from "../tracking/pageStorage"

export const COURSE_CONTEXT_MAX_AGE_MS = 60 * 60 * 1000

const FIRST_POSITION = 1

export class CourseSections {
  private positionBySectionName = new Map<string, number>()
  private positionByMoodleNumber: CourseContext["positionByMoodleNumber"] = {}
  private sectionByModuleKey: CourseContext["sectionByModuleKey"] = {}

  /** The position of a section, or the next free one for a section without recorded items. */
  findPosition(sectionName: string): number {
    const nextPosition = this.positionBySectionName.size + FIRST_POSITION
    return this.positionBySectionName.get(sectionName) ?? nextPosition
  }

  getPosition(sectionName: string): number {
    const position = this.findPosition(sectionName)
    this.positionBySectionName.set(sectionName, position)
    return position
  }

  recordItem(sectionName: string, moodleNumber: number | undefined, itemHref: string): void {
    const position = this.getPosition(sectionName)
    if (moodleNumber !== undefined) {
      this.positionByMoodleNumber[moodleNumber] ??= position
    }

    const moduleKey = getModuleKey(itemHref)
    if (moduleKey) {
      this.sectionByModuleKey[moduleKey] ??= { name: sectionName, moodleNumber }
    }
  }

  getCourseContext(): CourseContext {
    return {
      positionBySectionName: Object.fromEntries(this.positionBySectionName),
      positionByMoodleNumber: this.positionByMoodleNumber,
      sectionByModuleKey: this.sectionByModuleKey,
      updatedAt: Date.now(),
    }
  }
}

export function getPositionInCourse(
  context: CourseContext,
  section: SectionOfModule
): number | undefined {
  if (section.moodleNumber !== undefined) {
    const positionOfMoodleNumber = context.positionByMoodleNumber[section.moodleNumber]
    if (positionOfMoodleNumber !== undefined) {
      return positionOfMoodleNumber
    }
  }

  // A section can be named like a property every object has, "constructor" for example
  const positionOfName = context.positionBySectionName[section.name]
  return typeof positionOfName === "number" ? positionOfName : undefined
}

// Never throws. Without a recent stored context and without a loaded one, the result is the
// stored context however old, or undefined.
export async function resolveCourseContext(
  courseLink: string | undefined,
  storage: PageStorage,
  loadCourseContext: (courseLink: string) => Promise<CourseContext | undefined>,
  now = Date.now()
): Promise<CourseContext | undefined> {
  if (!courseLink) {
    return undefined
  }

  let context: CourseContext | undefined
  try {
    context = await storage.getCourseContext(courseLink)
    const isRecent = context !== undefined && now - context.updatedAt < COURSE_CONTEXT_MAX_AGE_MS
    if (isRecent) {
      return context
    }

    const loadedContext = await loadCourseContext(courseLink)
    if (loadedContext) {
      context = loadedContext
      await storage.setCourseContext(courseLink, loadedContext)
    }
  } catch (error) {
    logger.debug({ error }, `Could not load the course context of ${courseLink}`)
  }

  return context
}

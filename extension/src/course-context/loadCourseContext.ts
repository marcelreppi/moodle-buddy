import { CourseContext, ExtensionOptions } from "types"
import CoursePage from "../models/CoursePage"
import { PageStorage } from "../tracking/pageStorage"

// Not in courseContext.ts, because that would be a circular import: MoodlePage imports
// courseContext.ts, and this function needs CoursePage, which extends MoodlePage.
export async function loadCourseContext(
  courseLink: string,
  storage: PageStorage,
  options: ExtensionOptions
): Promise<CourseContext | undefined> {
  const courseDocument = await storage.fetchDocument?.(courseLink)
  if (!courseDocument) {
    return undefined
  }

  return new CoursePage(courseLink, courseDocument, options).readCourseContext()
}

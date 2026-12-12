import { CourseContext, ExtensionOptions } from "types"
import CoursePage from "../models/CoursePage"
import { PageStorage } from "../tracking/pageStorage"

/**
 * Reads the context of a course from its course page. Resolves to undefined when the storage
 * cannot load pages or the course page is not available.
 */
export async function loadCourseContext(
  courseLink: string,
  storage: PageStorage,
  options: ExtensionOptions
): Promise<CourseContext | undefined> {
  const courseDocument = await storage.fetchDocument?.(courseLink)
  if (!courseDocument) return undefined

  return new CoursePage(courseLink, courseDocument, options).readCourseContext()
}

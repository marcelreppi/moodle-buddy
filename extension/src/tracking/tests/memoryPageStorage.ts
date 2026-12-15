import { CourseContextByCourseLink, ExtensionStorage, StoredCourseData } from "types"
import { resolveSectionNumbering } from "@shared/sectionNumbering"
import { PageStorage } from "../pageStorage"

export interface MemoryPageStorage extends PageStorage {
  courseData: StoredCourseData
  courseContext: CourseContextByCourseLink
}

/**
 * In-memory storage for tests. Accepts an `ExtensionStorage`-shaped object and writes tracking
 * data into its `courseData`, so tests can inspect what a scan stored.
 */
export function createMemoryPageStorage({
  options,
  courseData = {},
  courseContext = {},
  sectionNumbering,
  documents,
}: Pick<ExtensionStorage, "options"> &
  Partial<Pick<ExtensionStorage, "courseData" | "sectionNumbering">> & {
    courseContext?: CourseContextByCourseLink
    documents?: Record<string, Document>
  }): MemoryPageStorage {
  const storage: MemoryPageStorage = {
    courseData,
    courseContext,
    async getOptions() {
      return options
    },
    async getSectionNumbering() {
      return resolveSectionNumbering(sectionNumbering, options)
    },
    async getPageData(link) {
      return this.courseData[link]
    },
    async setPageData(link, data) {
      this.courseData[link] = data
    },
    async getCourseContext(courseLink) {
      return this.courseContext[courseLink]
    },
    async setCourseContext(courseLink, context) {
      this.courseContext[courseLink] = context
    },
  }

  if (documents) {
    storage.fetchDocument = async (url) => documents[url]
  }

  return storage
}

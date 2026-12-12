import { Activity, CourseContext, Resource, SectionNumbering } from "types"
import { getModuleKey } from "@shared/parser"
import logger from "@shared/logger"
import { PageStorage } from "../tracking/pageStorage"

/**
 * Stored context older than this is read from the course page again before it is used. Every
 * scan of the course page renews it as well, so this only matters for courses that are neither
 * opened nor scanned from the dashboard or in the background.
 */
export const COURSE_CONTEXT_MAX_AGE_MS = 60 * 60 * 1000

interface ScannedCoursePage {
  resources: Resource[]
  activities: Activity[]
  /** Section name to its position among the sections with content, counted from 0. */
  sectionIndices: Record<string, number>
  /** Section name to the number Moodle gives the section, where the page states it. */
  sectionNumbers: Record<string, number>
}

/** Summarises a scanned course page: its sections and which section each module is in. */
export function buildCourseContext(page: ScannedCoursePage, now = Date.now()): CourseContext {
  const sections: CourseContext["sections"] = {}
  for (const [name, index] of Object.entries(page.sectionIndices)) {
    sections[name] = { position: index + 1 }
    if (page.sectionNumbers[name] !== undefined) sections[name].number = page.sectionNumbers[name]
  }

  const modules: CourseContext["modules"] = {}
  for (const { href, section } of [...page.resources, ...page.activities]) {
    const moduleKey = getModuleKey(href)
    if (moduleKey) modules[moduleKey] ??= section
  }

  return { sections, modules, updatedAt: now }
}

/**
 * The number of a section of the course page in the given numbering, or undefined when the
 * course page does not list the section.
 */
export function getSectionIndexFromContext(
  context: CourseContext | undefined,
  sectionName: string | undefined,
  numbering: SectionNumbering
): number | undefined {
  if (!context || sectionName === undefined) return undefined

  const section = context.sections[sectionName]
  if (!section) return undefined

  if (numbering === "course" || section.number === undefined) return section.position

  // Moodle starts at 0 with the general section, names of downloads start at 1
  return section.number + 1
}

/** The position on the course page of the section that Moodle gives the number `number`. */
export function getSectionPositionByNumber(
  context: CourseContext | undefined,
  number: number | undefined
): number | undefined {
  if (!context || number === undefined) return undefined

  return Object.values(context.sections).find((section) => section.number === number)?.position
}

/**
 * Finds the context of a course for one of its section or activity pages.
 *
 * Stored context is used while it is recent. Otherwise `loadCourseContext` gets the chance to
 * read it from the course page. Whenever that fails the stored context is used, however old,
 * and without any context the result is undefined: the page then falls back to what it shows
 * itself. This never throws.
 */
export async function resolveCourseContext(
  courseLink: string | undefined,
  storage: PageStorage,
  loadCourseContext: (courseLink: string) => Promise<CourseContext | undefined>,
  now = Date.now()
): Promise<CourseContext | undefined> {
  if (!courseLink) return undefined

  let storedContext: CourseContext | undefined
  try {
    storedContext = await storage.getCourseContext(courseLink)
    if (storedContext && now - storedContext.updatedAt < COURSE_CONTEXT_MAX_AGE_MS) {
      return storedContext
    }

    const loadedContext = await loadCourseContext(courseLink)
    if (loadedContext) {
      await storage.setCourseContext(courseLink, loadedContext)
      return loadedContext
    }
  } catch (error) {
    logger.debug({ error }, `Could not load the course context of ${courseLink}`)
  }

  return storedContext
}

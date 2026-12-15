import { describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { CourseContext } from "types"
import { createMemoryPageStorage } from "../../tracking/tests/memoryPageStorage"
import { COURSE_CONTEXT_MAX_AGE_MS, CourseSections, resolveCourseContext } from "../courseContext"

const courseLink = "https://moodle.example.edu/course/view.php?id=42"
const now = 1_000_000_000

function createContext(overrides: Partial<CourseContext> = {}): CourseContext {
  return {
    positionBySectionName: { General: 1, "Week 3": 2 },
    positionByMoodleNumber: { 0: 1, 3: 2 },
    sectionByModuleKey: { "assign:8": { name: "Week 3", moodleNumber: 3 } },
    updatedAt: now,
    ...overrides,
  }
}

describe("CourseSections", () => {
  it("tracks legacy positions, including unnumbered sections, without treating embedded files as modules", () => {
    const sections = new CourseSections()
    sections.recordItem("General", 0, "https://example.edu/pluginfile.php/1/notes.pdf")
    sections.recordItem("Week 3", 3, "https://example.edu/mod/assign/view.php?id=8")
    sections.recordItem("Tiles", undefined, "https://example.edu/mod/folder/view.php?id=7")
    const context = sections.getCourseContext()
    expect(context.positionBySectionName).toEqual({ General: 1, "Week 3": 2, Tiles: 3 })
    expect(context.positionByMoodleNumber).toEqual({ 0: 1, 3: 2 })
    expect(context.sectionByModuleKey).toEqual({
      "assign:8": { name: "Week 3", moodleNumber: 3 },
      "folder:7": { name: "Tiles" },
    })
  })

  it("handles section names that are also Object properties", () => {
    const sections = new CourseSections()
    expect(sections.getPosition("constructor")).toBe(1)
    expect(sections.getPosition("__proto__")).toBe(2)
    expect(sections.getCourseContext().positionBySectionName["__proto__"]).toBe(2)
  })
})

describe("resolveCourseContext", () => {
  const options = defaultExtensionOptions

  it("uses recent stored context without loading the course page", async () => {
    const stored = createContext({ updatedAt: now - COURSE_CONTEXT_MAX_AGE_MS + 1 })
    const storage = createMemoryPageStorage({ options, courseContext: { [courseLink]: stored } })
    const load = vi.fn()

    expect(await resolveCourseContext(courseLink, storage, load, now)).toBe(stored)
    expect(load).not.toHaveBeenCalled()
  })

  it("loads and stores the context when none is stored", async () => {
    const storage = createMemoryPageStorage({ options })
    const loaded = createContext()

    expect(await resolveCourseContext(courseLink, storage, async () => loaded, now)).toBe(loaded)
    expect(storage.courseContext).toEqual({ [courseLink]: loaded })
  })

  it("uses the loaded context even when it cannot be saved", async () => {
    const storage = createMemoryPageStorage({ options })
    storage.setCourseContext = async () => {
      throw new Error("quota exceeded")
    }
    const loaded = createContext()
    expect(await resolveCourseContext(courseLink, storage, async () => loaded, now)).toBe(loaded)
  })

  it("replaces stored context that is too old", async () => {
    const stored = createContext({ updatedAt: now - COURSE_CONTEXT_MAX_AGE_MS })
    const storage = createMemoryPageStorage({ options, courseContext: { [courseLink]: stored } })
    const loaded = createContext({ sectionByModuleKey: {} })

    expect(await resolveCourseContext(courseLink, storage, async () => loaded, now)).toBe(loaded)
    expect(storage.courseContext[courseLink]).toBe(loaded)
  })

  it("keeps old context when the course page cannot be loaded", async () => {
    const stored = createContext({ updatedAt: 0 })
    const storage = createMemoryPageStorage({ options, courseContext: { [courseLink]: stored } })

    expect(await resolveCourseContext(courseLink, storage, async () => undefined, now)).toBe(stored)
    const failing = async () => {
      throw new Error("offline")
    }
    expect(await resolveCourseContext(courseLink, storage, failing, now)).toBe(stored)
    expect(storage.courseContext[courseLink]).toBe(stored)
  })

  it("is undefined when there is nothing stored and nothing to load", async () => {
    const storage = createMemoryPageStorage({ options })
    const failing = async () => {
      throw new Error("offline")
    }

    expect(await resolveCourseContext(courseLink, storage, async () => undefined, now)).toBe(
      undefined
    )
    expect(await resolveCourseContext(courseLink, storage, failing, now)).toBeUndefined()
    expect(storage.courseContext).toEqual({})
  })

  it("is undefined when the storage fails", async () => {
    const storage = createMemoryPageStorage({ options })
    storage.getCourseContext = async () => {
      throw new Error("storage unavailable")
    }

    expect(
      await resolveCourseContext(courseLink, storage, async () => createContext(), now)
    ).toBeUndefined()
  })

  it("is undefined for a page that does not reveal its course", async () => {
    const load = vi.fn()
    const storage = createMemoryPageStorage({ options })

    expect(await resolveCourseContext(undefined, storage, load, now)).toBeUndefined()
    expect(load).not.toHaveBeenCalled()
  })
})

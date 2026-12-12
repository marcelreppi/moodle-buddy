import { describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { CourseContext, Resource } from "types"
import { createMemoryPageStorage } from "../../tracking/pageStorage"
import {
  COURSE_CONTEXT_MAX_AGE_MS,
  buildCourseContext,
  getSectionIndexFromContext,
  getSectionPositionByNumber,
  resolveCourseContext,
} from "../courseContext"

const courseLink = "https://moodle.example.edu/course/view.php?id=42"
const now = 1_000_000_000

function createContext(overrides: Partial<CourseContext> = {}): CourseContext {
  return {
    sections: { General: { position: 1, number: 0 }, "Week 3": { position: 2, number: 3 } },
    modules: { "assign:8": "Week 3" },
    updatedAt: now,
    ...overrides,
  }
}

function createResource(overrides: Partial<Resource>): Resource {
  return {
    href: "https://moodle.example.edu/mod/resource/view.php?id=1",
    name: "File",
    section: "General",
    type: "file",
    isNew: false,
    isUpdated: false,
    resourceIndex: 1,
    sectionIndex: 0,
    ...overrides,
  } as Resource
}

describe("buildCourseContext", () => {
  it("records the sections of the course page and the section of every module", () => {
    const context = buildCourseContext(
      {
        resources: [
          createResource({}),
          createResource({
            href: "https://moodle.example.edu/mod/folder/view.php?id=7",
            section: "Week 3",
          }),
          // Not a module: a file embedded in the text of a section
          createResource({
            href: "https://moodle.example.edu/pluginfile.php/1/notes.pdf",
            section: "Week 3",
          }),
        ],
        activities: [
          {
            href: "https://moodle.example.edu/mod/assign/view.php?id=8",
            name: "Essay",
            section: "Week 3",
            type: "activity",
            activityType: "assign",
            isNew: false,
            isUpdated: false,
            resourceIndex: 1,
            sectionIndex: 3,
          },
        ],
        sectionIndices: { General: 0, "Week 3": 1, Tiles: 2 },
        sectionNumbers: { General: 0, "Week 3": 3 },
      },
      now
    )

    expect(context).toEqual({
      sections: {
        General: { position: 1, number: 0 },
        "Week 3": { position: 2, number: 3 },
        // A section whose number the course page does not state
        Tiles: { position: 3 },
      },
      modules: { "resource:1": "General", "folder:7": "Week 3", "assign:8": "Week 3" },
      updatedAt: now,
    })
  })
})

describe("getSectionIndexFromContext", () => {
  it("is the position on the course page in the numbering of the course page", () => {
    expect(getSectionIndexFromContext(createContext(), "Week 3", "course")).toBe(2)
  })

  it("is the number of Moodle plus one in the numbering of Moodle", () => {
    expect(getSectionIndexFromContext(createContext(), "Week 3", "moodle")).toBe(4)
    expect(getSectionIndexFromContext(createContext(), "General", "moodle")).toBe(1)
  })

  it("is the position where the course page does not state the number of Moodle", () => {
    const context = createContext({ sections: { "Week 3": { position: 2 } } })
    expect(getSectionIndexFromContext(context, "Week 3", "moodle")).toBe(2)
  })

  it("is undefined without context or for a section the course page does not list", () => {
    expect(getSectionIndexFromContext(undefined, "Week 3", "course")).toBeUndefined()
    expect(getSectionIndexFromContext(createContext(), "Week 9", "course")).toBeUndefined()
    expect(getSectionIndexFromContext(createContext(), undefined, "moodle")).toBeUndefined()
  })
})

describe("getSectionPositionByNumber", () => {
  it("finds the position of the section with a number of Moodle", () => {
    expect(getSectionPositionByNumber(createContext(), 3)).toBe(2)
    expect(getSectionPositionByNumber(createContext(), 0)).toBe(1)
  })

  it("is undefined for an unknown number and without context", () => {
    expect(getSectionPositionByNumber(createContext(), 2)).toBeUndefined()
    expect(getSectionPositionByNumber(createContext(), undefined)).toBeUndefined()
    expect(getSectionPositionByNumber(undefined, 3)).toBeUndefined()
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

  it("replaces stored context that is too old", async () => {
    const stored = createContext({ updatedAt: now - COURSE_CONTEXT_MAX_AGE_MS })
    const storage = createMemoryPageStorage({ options, courseContext: { [courseLink]: stored } })
    const loaded = createContext({ modules: {} })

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

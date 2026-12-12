import { parseHTML } from "linkedom"
import { describe, expect, it } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { SectionNumbering } from "types"
import ActivityPage from "../ActivityPage"
import CoursePage from "../CoursePage"
import SectionPage from "../SectionPage"
import { MemoryPageStorage, createMemoryPageStorage } from "../../tracking/pageStorage"

const base = "https://moodle.example.edu"
const courseLink = `${base}/course/view.php?id=42`
const sectionLink = `${base}/course/section.php?id=12`
const assignmentLink = `${base}/mod/assign/view.php?id=8`
const notesLink = `${base}/mod/resource/view.php?id=7`
const briefLink = `${base}/pluginfile.php/1/mod_assign/intro/brief.pdf`

function createDocument(body: string): Document {
  return parseHTML(`<html><body class="course-42">${body}</body></html>`)
    .document as unknown as Document
}

const weekThreeModules = `
  <li id="module-7" class="activity resource">
    <a href="${notesLink}"><span class="instancename">Lecture notes</span></a>
  </li>
  <li id="module-8" class="activity modtype_assign">
    <a href="${assignmentLink}"><span class="instancename">Assignment 1</span></a>
  </li>
`

/**
 * A course whose section 2 is empty: "Week 3" is section 3 for Moodle and the third section
 * in which the course page finds something.
 */
function createCourseDocument(): Document {
  const file = (id: number, name: string) => `
    <li id="module-${id}" class="activity resource">
      <a href="${base}/mod/resource/view.php?id=${id}"><span class="instancename">${name}</span></a>
    </li>`

  return createDocument(`
    <div class="page-header-headings"><h1>Mathematical Foundations</h1></div>
    <div id="region-main">
      <ul>
        <li id="section-0" aria-label="General"><ul>${file(1, "Syllabus")}</ul></li>
        <li id="section-1" aria-label="Week 1"><ul>${file(2, "Slides")}</ul></li>
        <li id="section-2" aria-label="Week 2"><ul></ul></li>
        <li id="section-3" aria-label="Week 3"><ul>${weekThreeModules}</ul></li>
      </ul>
    </div>
  `)
}

/** The page of section "Week 3". */
function createSectionDocument(): Document {
  return createDocument(`
    <div id="page-navbar">
      <ol class="breadcrumb">
        <li class="breadcrumb-item">
          <a href="${courseLink}" title="Mathematical Foundations">MF-101</a>
        </li>
        <li class="breadcrumb-item"><span data-section-name-for="12">Week 3</span></li>
      </ol>
    </div>
    <div id="region-main">
      <ul><li id="section-3" data-id="12"><ul>${weekThreeModules}</ul></li></ul>
    </div>
  `)
}

/** The page of "Assignment 1", which does not say which section the assignment is in. */
function createActivityDocument(): Document {
  return createDocument(`
    <div id="page-navbar">
      <ol class="breadcrumb">
        <li class="breadcrumb-item">
          <a href="${courseLink}" title="Mathematical Foundations">MF-101</a>
        </li>
        <li class="breadcrumb-item">Assignment 1</li>
      </ol>
    </div>
    <div id="region-main"><a href="${briefLink}">brief.pdf</a></div>
  `)
}

function createStorage(
  sectionNumbering: SectionNumbering,
  documents?: Record<string, Document>
): MemoryPageStorage {
  return createMemoryPageStorage({ options: defaultExtensionOptions, sectionNumbering, documents })
}

const createCoursePage = () =>
  new CoursePage(courseLink, createCourseDocument(), { ...defaultExtensionOptions })
const createSectionPage = () =>
  new SectionPage(sectionLink, createSectionDocument(), { ...defaultExtensionOptions })
const createActivityPage = (link = assignmentLink) =>
  new ActivityPage(link, createActivityDocument(), { ...defaultExtensionOptions })

const sections = (page: CoursePage | ActivityPage) =>
  page.resources.map((r) => [r.name, r.section, r.sectionIndex])

describe("course context", () => {
  it("is stored when a course page is scanned, in either numbering", async () => {
    for (const numbering of ["course", "moodle"] as const) {
      const storage = createStorage(numbering)

      await createCoursePage().scan(storage)

      expect(storage.courseContext[courseLink]).toMatchObject({
        sections: {
          General: { position: 1, number: 0 },
          "Week 1": { position: 2, number: 1 },
          "Week 3": { position: 3, number: 3 },
        },
        modules: {
          "resource:1": "General",
          "resource:2": "Week 1",
          "resource:7": "Week 3",
          "assign:8": "Week 3",
        },
      })
    }
  })

  it("is not replaced by a section page", async () => {
    const storage = createStorage("course")
    await createCoursePage().scan(storage)
    const stored = storage.courseContext[courseLink]

    await createSectionPage().scan(storage)

    expect(storage.courseContext).toEqual({ [courseLink]: stored })
  })
})

describe("SectionPage in the numbering of the course page", () => {
  it("numbers its section like the course page once the course page was scanned", async () => {
    const storage = createStorage("course")
    const course = createCoursePage()
    await course.scan(storage)
    const section = createSectionPage()

    await section.scan(storage)

    expect(sections(course)).toContainEqual(["Lecture notes", "Week 3", 3])
    expect(sections(section)).toEqual([["Lecture notes", "Week 3", 3]])
    expect(section.activities[0]).toMatchObject({ section: "Week 3", sectionIndex: 3 })
  })

  it("loads the course page when no context is stored", async () => {
    const storage = createStorage("course", { [courseLink]: createCourseDocument() })
    const section = createSectionPage()

    await section.scan(storage)

    expect(sections(section)).toEqual([["Lecture notes", "Week 3", 3]])
    expect(storage.courseContext[courseLink]).toBeDefined()
    // Reading the course page for its context must not mark its files as seen
    expect(Object.keys(storage.courseData)).toEqual([sectionLink])
  })

  it("falls back to the number of Moodle plus one without course context", async () => {
    const section = createSectionPage()

    await section.scan(createStorage("course"))

    expect(sections(section)).toEqual([["Lecture notes", "Week 3", 4]])
  })

  it("falls back when the course page cannot be loaded", async () => {
    const storage = createStorage("course")
    storage.fetchDocument = async () => {
      throw new Error("offline")
    }
    const section = createSectionPage()

    await section.scan(storage)

    expect(sections(section)).toEqual([["Lecture notes", "Week 3", 4]])
    expect(storage.courseContext).toEqual({})
  })

  it("falls back for a section the course page does not list", async () => {
    const storage = createStorage("course")
    await createCoursePage().scan(storage)
    const document = createSectionDocument()
    document.querySelector("#section-3")?.setAttribute("id", "section-9")
    document.querySelector("[data-section-name-for]")!.textContent = "Week 9"
    const section = new SectionPage(sectionLink, document, { ...defaultExtensionOptions })

    await section.scan(storage)

    expect(sections(section)).toEqual([["Lecture notes", "Week 9", 10]])
  })
})

describe("SectionPage in the numbering of Moodle", () => {
  it("needs no course page", async () => {
    let loaded = 0
    const storage = createStorage("moodle")
    storage.fetchDocument = async () => {
      loaded++
      return createCourseDocument()
    }
    const section = createSectionPage()

    await section.scan(storage)

    expect(sections(section)).toEqual([["Lecture notes", "Week 3", 4]])
    expect(loaded).toBe(0)
    expect(storage.courseContext).toEqual({})
  })
})

describe("ActivityPage", () => {
  it("reports the section the course page lists the activity in", async () => {
    for (const [numbering, number] of [
      ["course", 3],
      ["moodle", 4],
    ] as const) {
      const storage = createStorage(numbering)
      await createCoursePage().scan(storage)
      const activity = createActivityPage()

      await activity.scan(storage)

      expect(sections(activity)).toEqual([["brief.pdf", "Week 3", number]])
    }
  })

  it("uses the number of each numbering", async () => {
    const scanIn = async (numbering: SectionNumbering) => {
      const document = createCourseDocument()
      document.querySelector("#section-1")?.remove()
      const storage = createStorage(numbering, { [courseLink]: document })
      const activity = createActivityPage()
      await activity.scan(storage)
      return sections(activity)
    }

    expect(await scanIn("course")).toEqual([["brief.pdf", "Week 3", 2]])
    expect(await scanIn("moodle")).toEqual([["brief.pdf", "Week 3", 4]])
  })

  it("loads the course page when no context is stored, without marking its files as seen", async () => {
    const storage = createStorage("moodle", { [courseLink]: createCourseDocument() })
    const activity = createActivityPage()

    await activity.scan(storage)

    expect(sections(activity)).toEqual([["brief.pdf", "Week 3", 4]])
    expect(storage.courseContext[courseLink]).toBeDefined()
    expect(Object.keys(storage.courseData)).toEqual([assignmentLink])
  })

  it("does not load the course page again while its context is recent", async () => {
    let loaded = 0
    const storage = createStorage("moodle")
    storage.fetchDocument = async () => {
      loaded++
      return createCourseDocument()
    }

    await createActivityPage().scan(storage)
    await createActivityPage().scan(storage)

    expect(loaded).toBe(1)
  })

  it("reports no section, as before, without course context", async () => {
    for (const numbering of ["course", "moodle"] as const) {
      const activity = createActivityPage()

      await activity.scan(createStorage(numbering))

      expect(sections(activity)).toEqual([["brief.pdf", "", 1]])
    }
  })

  it("reports no section when the course page cannot be loaded", async () => {
    const storage = createStorage("moodle")
    storage.fetchDocument = async () => {
      throw new Error("offline")
    }
    const activity = createActivityPage()

    await activity.scan(storage)

    expect(sections(activity)).toEqual([["brief.pdf", "", 1]])
  })

  it("reports no section when the course page does not list the activity", async () => {
    const storage = createStorage("moodle")
    await createCoursePage().scan(storage)
    const activity = createActivityPage(`${base}/mod/assign/view.php?id=99`)

    await activity.scan(storage)

    expect(sections(activity)).toEqual([["brief.pdf", "", 1]])
  })
})

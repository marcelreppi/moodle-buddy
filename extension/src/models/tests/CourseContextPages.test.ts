import { parseHTML } from "linkedom"
import { describe, expect, it } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { SECTION_NUMBERING, SectionNumbering } from "@shared/sectionNumbering"
import ActivityPage from "../ActivityPage"
import CoursePage from "../CoursePage"
import SectionPage from "../SectionPage"
import { MemoryPageStorage, createMemoryPageStorage } from "../../tracking/tests/memoryPageStorage"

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

// Section 2 is empty: "Week 3" is section 3 for Moodle and the third section with content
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
    for (const numbering of [SECTION_NUMBERING.COURSE, SECTION_NUMBERING.MOODLE]) {
      const storage = createStorage(numbering)

      await createCoursePage().scan(storage)

      expect(storage.courseContext[courseLink]).toMatchObject({
        positionBySectionName: { General: 1, "Week 1": 2, "Week 3": 3 },
        positionByMoodleNumber: { 0: 1, 1: 2, 3: 3 },
        sectionByModuleKey: {
          "resource:1": { name: "General", moodleNumber: 0 },
          "resource:2": { name: "Week 1", moodleNumber: 1 },
          "resource:7": { name: "Week 3", moodleNumber: 3 },
          "assign:8": { name: "Week 3", moodleNumber: 3 },
        },
      })
    }
  })

  it("is not replaced by a section page", async () => {
    const storage = createStorage(SECTION_NUMBERING.COURSE)
    await createCoursePage().scan(storage)
    const stored = storage.courseContext[courseLink]

    await createSectionPage().scan(storage)

    expect(storage.courseContext).toEqual({ [courseLink]: stored })
  })
})

describe("SectionPage in the numbering of the course page", () => {
  it("numbers its section like the course page once the course page was scanned", async () => {
    const storage = createStorage(SECTION_NUMBERING.COURSE)
    const course = createCoursePage()
    await course.scan(storage)
    const section = createSectionPage()

    await section.scan(storage)

    expect(sections(course)).toContainEqual(["Lecture notes", "Week 3", 3])
    expect(sections(section)).toEqual([["Lecture notes", "Week 3", 3]])
    expect(section.activities[0]).toMatchObject({ section: "Week 3", sectionIndex: 3 })
  })

  it("loads the course page when no context is stored", async () => {
    const storage = createStorage(SECTION_NUMBERING.COURSE, {
      [courseLink]: createCourseDocument(),
    })
    const section = createSectionPage()

    await section.scan(storage)

    expect(sections(section)).toEqual([["Lecture notes", "Week 3", 3]])
    expect(storage.courseContext[courseLink]).toBeDefined()
    expect(Object.keys(storage.courseData)).toEqual([sectionLink])
  })

  it("falls back to the number of Moodle plus one without course context", async () => {
    const section = createSectionPage()

    await section.scan(createStorage(SECTION_NUMBERING.COURSE))

    expect(sections(section)).toEqual([["Lecture notes", "Week 3", 4]])
  })

  it("falls back when the course page cannot be loaded", async () => {
    const storage = createStorage(SECTION_NUMBERING.COURSE)
    storage.fetchDocument = async () => {
      throw new Error("offline")
    }
    const section = createSectionPage()

    await section.scan(storage)

    expect(sections(section)).toEqual([["Lecture notes", "Week 3", 4]])
    expect(storage.courseContext).toEqual({})
  })

  it("falls back for a section the course page does not list", async () => {
    const storage = createStorage(SECTION_NUMBERING.COURSE)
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
    const storage = createStorage(SECTION_NUMBERING.MOODLE)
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
      [SECTION_NUMBERING.COURSE, 3],
      [SECTION_NUMBERING.MOODLE, 4],
    ] as const) {
      const storage = createStorage(numbering)
      await createCoursePage().scan(storage)
      const activity = createActivityPage()

      await activity.scan(storage)

      expect(sections(activity)).toEqual([["brief.pdf", "Week 3", number]])
    }
  })

  it("keeps the module's own Moodle number when section titles repeat", async () => {
    for (const [mode, expected] of [
      [SECTION_NUMBERING.MOODLE, 4],
      [SECTION_NUMBERING.COURSE, 2],
    ] as const) {
      const document = createCourseDocument()
      document.querySelector("#section-1")!.setAttribute("aria-label", "Week 3")
      const storage = createStorage(mode)
      const course = new CoursePage(courseLink, document, defaultExtensionOptions)
      await course.scan(storage)
      const activity = createActivityPage()
      await activity.scan(storage)
      expect(course.activities[0].sectionIndex).toBe(expected)
      expect(sections(activity)).toEqual([["brief.pdf", "Week 3", expected]])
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

    expect(await scanIn(SECTION_NUMBERING.COURSE)).toEqual([["brief.pdf", "Week 3", 2]])
    expect(await scanIn(SECTION_NUMBERING.MOODLE)).toEqual([["brief.pdf", "Week 3", 4]])
  })

  it("loads the course page when no context is stored, without marking its files as seen", async () => {
    const storage = createStorage(SECTION_NUMBERING.MOODLE, {
      [courseLink]: createCourseDocument(),
    })
    const activity = createActivityPage()

    await activity.scan(storage)

    expect(sections(activity)).toEqual([["brief.pdf", "Week 3", 4]])
    expect(storage.courseContext[courseLink]).toBeDefined()
    expect(Object.keys(storage.courseData)).toEqual([assignmentLink])
  })

  it("does not load the course page again while its context is recent", async () => {
    let loaded = 0
    const storage = createStorage(SECTION_NUMBERING.MOODLE)
    storage.fetchDocument = async () => {
      loaded++
      return createCourseDocument()
    }

    await createActivityPage().scan(storage)
    await createActivityPage().scan(storage)

    expect(loaded).toBe(1)
  })

  it("reports no section, as before, without course context", async () => {
    for (const numbering of [SECTION_NUMBERING.COURSE, SECTION_NUMBERING.MOODLE]) {
      const activity = createActivityPage()

      await activity.scan(createStorage(numbering))

      expect(sections(activity)).toEqual([["brief.pdf", "", 1]])
    }
  })

  it("reports no section when the course page cannot be loaded", async () => {
    const storage = createStorage(SECTION_NUMBERING.MOODLE)
    storage.fetchDocument = async () => {
      throw new Error("offline")
    }
    const activity = createActivityPage()

    await activity.scan(storage)

    expect(sections(activity)).toEqual([["brief.pdf", "", 1]])
  })

  it("reports no section when the course page does not list the activity", async () => {
    const storage = createStorage(SECTION_NUMBERING.MOODLE)
    await createCoursePage().scan(storage)
    const activity = createActivityPage(`${base}/mod/assign/view.php?id=99`)

    await activity.scan(storage)

    expect(sections(activity)).toEqual([["brief.pdf", "", 1]])
  })
})

describe("the first scan after the update from version 1.59", () => {
  const websiteLink = `${base}/mod/url/view.php?id=1`
  const ICON_OF_MOODLE_3 = "icon"
  const ICON_OF_MOODLE_4 = "monologo?filtericon=1"

  function createCourseWithWebsiteLink(icon: string): Document {
    return createDocument(`
      <div id="region-main">
        <li id="section-0" aria-label="General"><ul>
          <li id="module-1" class="activity url modtype_url">
            <img class="activityicon" src="${base}/theme/image.php/boost/url/1/${icon}" />
            <a href="${websiteLink}"><span class="instancename">Course website</span></a>
          </li>
        </ul></li>
        <li id="section-1" aria-label="Week 1"><ul>
          <li id="module-7" class="activity resource">
            <a href="${notesLink}"><span class="instancename">Lecture notes</span></a>
          </li>
        </ul></li>
      </div>
    `)
  }

  async function scanAfterUpdate(icon: string) {
    const storage = createMemoryPageStorage({
      options: defaultExtensionOptions,
      sectionNumbering: SECTION_NUMBERING.COURSE,
      courseData: {
        [courseLink]: {
          seenResources: [notesLink],
          newResources: [],
          seenActivities: [],
          newActivities: [],
        },
      },
    })
    const course = new CoursePage(
      courseLink,
      createCourseWithWebsiteLink(icon),
      defaultExtensionOptions
    )
    await course.scan(storage)
    return { link: course.activities[0], file: course.resources[0] }
  }

  it("treats a website link of Moodle 3 like version 1.59, which ignored it", async () => {
    const { link, file } = await scanAfterUpdate(ICON_OF_MOODLE_3)
    expect(link).toMatchObject({ href: websiteLink, isNew: false })
    expect(file.sectionIndex).toBe(1)
  })

  it("treats a website link of Moodle 4 like version 1.59, which listed it", async () => {
    const { link, file } = await scanAfterUpdate(ICON_OF_MOODLE_4)
    expect(link).toMatchObject({ href: websiteLink, isNew: true })
    expect(file.sectionIndex).toBe(2)
  })
})

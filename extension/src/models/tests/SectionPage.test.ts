import { parseHTML } from "linkedom"
import { describe, expect, it } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { SECTION_NUMBERING, SectionNumbering } from "@shared/sectionNumbering"
import { ExtensionStorage } from "types"
import CoursePage from "../CoursePage"
import SectionPage from "../SectionPage"
import { createMemoryPageStorage } from "../../tracking/tests/memoryPageStorage"

function createDocument(main = '<main id="region-main"></main>'): Document {
  return parseHTML(`
    <html>
      <body>
        <nav id="page-navbar">
          <ol><li><a title="Mathematical Foundations">MF-101</a></li></ol>
        </nav>
        ${main}
      </body>
    </html>
  `).document as unknown as Document
}

describe("SectionPage", () => {
  it("reads its course context from the navbar", () => {
    const section = new SectionPage(
      "https://moodle.example.edu/course/view.php?id=42&section=3",
      createDocument(),
      { ...defaultExtensionOptions }
    )

    expect(section.name).toBe("Mathematical Foundations")
    expect(section.shortcut).toBe("MF-101")
    expect(section).toBeInstanceOf(CoursePage)
  })

  it("does not take the title of the section for the short name of the course", () => {
    const { document } = parseHTML(`
      <html>
        <body>
          <div id="page-navbar">
            <ol class="breadcrumb">
              <li class="breadcrumb-item"><a href="https://moodle.example.edu/my/">Dashboard</a></li>
              <li class="breadcrumb-item">
                <a
                  href="https://moodle.example.edu/course/view.php?id=42"
                  title="Mathematical Foundations"
                  >MF-101</a
                >
              </li>
              <li class="breadcrumb-item">
                <a
                  href="https://moodle.example.edu/course/section.php?id=7"
                  aria-current="page"
                  data-section-name-for="7"
                  >Week 3</a
                >
              </li>
            </ol>
          </div>
          <main id="region-main"></main>
        </body>
      </html>
    `)
    const section = new SectionPage(
      "https://moodle.example.edu/course/section.php?id=7",
      document as unknown as Document,
      { ...defaultExtensionOptions }
    )

    expect(section.shortcut).toBe("MF-101")
  })

  it("reports an unknown short name when the page does not link to its course", () => {
    const { document } = parseHTML(`
      <html>
        <body>
          <div id="page-navbar"><ol><li><span>Week 3</span></li></ol></div>
          <ul class="nav-tabs">
            <li><a class="nav-link active" title="Week 3">Week 3</a></li>
          </ul>
          <main id="region-main">
            <ul>
              <li id="section-3" data-sectionname="Week 3"></li>
            </ul>
          </main>
        </body>
      </html>
    `)
    const section = new SectionPage(
      "https://moodle.example.edu/course/view.php?id=42&section=3",
      document as unknown as Document,
      { ...defaultExtensionOptions }
    )

    expect(section.shortcut).toBe("Unknown Shortcut")
  })

  it("reports an unknown short name when the breadcrumb links to the section but not to the course", () => {
    const { document } = parseHTML(`
      <html>
        <body>
          <div id="page-navbar">
            <ol class="breadcrumb">
              <li class="breadcrumb-item">
                <a href="https://moodle.example.edu/course/index.php?categoryid=4">Mathematics</a>
              </li>
              <li class="breadcrumb-item">
                <a
                  href="https://moodle.example.edu/course/view.php?id=42&amp;section=3"
                  aria-current="page"
                  >Week 3</a
                >
              </li>
            </ol>
          </div>
          <main id="region-main"></main>
        </body>
      </html>
    `)
    const section = new SectionPage(
      "https://moodle.example.edu/course/view.php?id=42&section=3",
      document as unknown as Document,
      { ...defaultExtensionOptions }
    )

    expect(section.shortcut).toBe("Unknown Shortcut")
  })

  it("reads the short name from a course breadcrumb that links to the first section", () => {
    const { document } = parseHTML(`
      <html>
        <body>
          <div id="page-navbar">
            <ol class="breadcrumb">
              <li class="breadcrumb-item"><a href="https://moodle.example.edu/my/">Dashboard</a></li>
              <li class="breadcrumb-item">
                <a
                  href="https://moodle.example.edu/course/view.php?id=42&amp;section=0"
                  title="Mathematical Foundations"
                  >MF-101</a
                >
              </li>
              <li class="breadcrumb-item">
                <a
                  href="https://moodle.example.edu/course/view.php?id=42&amp;section=3"
                  aria-current="page"
                  >Week 3</a
                >
              </li>
            </ol>
          </div>
          <main id="region-main"></main>
        </body>
      </html>
    `)
    const section = new SectionPage(
      "https://moodle.example.edu/course/view.php?id=42&section=3",
      document as unknown as Document,
      { ...defaultExtensionOptions }
    )

    expect(section.name).toBe("Mathematical Foundations")
    expect(section.shortcut).toBe("MF-101")
  })

  it("stores section updates separately from the full course", async () => {
    const courseLink = "https://moodle.example.edu/course/view.php?id=42"
    const sectionLink = `${courseLink}&section=3`
    const storedCourseData = {
      seenResources: ["https://moodle.example.edu/mod/resource/view.php?id=1"],
      newResources: [],
      seenActivities: ["https://moodle.example.edu/mod/assign/view.php?id=2"],
      newActivities: [],
    }
    const storage: ExtensionStorage = {
      options: defaultExtensionOptions,
      browserId: "test",
      overviewCourseLinks: [],
      nUpdates: 0,
      userHasRated: false,
      totalDownloadedFiles: 0,
      rateHintLevel: 0,
      courseData: { [courseLink]: storedCourseData },
      lastBackgroundScanMillis: 0,
    }
    const section = new SectionPage(sectionLink, createDocument(), {
      ...defaultExtensionOptions,
    })
    await section.scan(createMemoryPageStorage(storage))

    expect(storage.courseData[courseLink]).toEqual(storedCourseData)
    expect(storage.courseData[sectionLink]).toEqual({
      seenResources: [],
      newResources: [],
      seenActivities: [],
      newActivities: [],
      tracksWebsiteLinks: true,
      lastModifiedHeaders: {},
    })
  })

  it("compares section resources and activities with the section storage entry", async () => {
    const sectionLink = "https://moodle.example.edu/course/view.php?id=42&section=3"
    const resourceLink = "https://moodle.example.edu/mod/resource/view.php?id=7"
    const activityLink = "https://moodle.example.edu/mod/assign/view.php?id=8"
    const storage: ExtensionStorage = {
      options: defaultExtensionOptions,
      browserId: "test",
      overviewCourseLinks: [],
      nUpdates: 0,
      userHasRated: false,
      totalDownloadedFiles: 0,
      rateHintLevel: 0,
      courseData: {
        [sectionLink]: {
          seenResources: [resourceLink],
          newResources: [],
          seenActivities: [],
          newActivities: [],
        },
      },
      lastBackgroundScanMillis: 0,
    }
    const document = createDocument(`
      <main id="region-main">
        <section id="section-3" aria-label="Week 3">
          <li id="module-1" class="activity resource">
            <a href="${resourceLink}"><span class="instancename">Lecture notes</span></a>
          </li>
          <li id="module-2" class="activity modtype_assign">
            <a href="${activityLink}"><span class="instancename">Assignment</span></a>
          </li>
        </section>
      </main>
    `)
    const section = new SectionPage(sectionLink, document, { ...defaultExtensionOptions })

    await section.scan(createMemoryPageStorage(storage))

    expect(section.resources[0]).toMatchObject({ href: resourceLink, isNew: false })
    expect(section.activities[0]).toMatchObject({ href: activityLink, isNew: true })
  })

  describe("sections of the listed items", () => {
    const courseLink = "https://moodle.example.edu/course/view.php?id=42"

    function file(id: number, name: string): string {
      return `
        <li id="module-${id}" class="activity resource modtype_resource">
          <a href="https://moodle.example.edu/mod/resource/view.php?id=${id}">
            <span class="instancename">${name}</span>
          </a>
        </li>`
    }

    async function scanSections(
      link: string,
      body: string,
      sectionNumbering?: SectionNumbering,
      documentTitle = ""
    ) {
      const { document } = parseHTML(
        `<html><head><title>${documentTitle}</title></head><body>${body}</body></html>`
      )
      const section = new SectionPage(link, document as unknown as Document, {
        ...defaultExtensionOptions,
      })
      await section.scan(
        createMemoryPageStorage({ options: defaultExtensionOptions, sectionNumbering })
      )

      return section.resources.map((r) => [r.name, r.section, r.sectionIndex])
    }

    const breadcrumb = (items: string) => `
      <div id="page-navbar"><ol class="breadcrumb">
        <li class="breadcrumb-item">
          <a href="${courseLink}" title="Mathematical Foundations">MF-101</a>
        </li>
        ${items}
      </ol></div>`

    it("numbers sections the same way in both numberings", async () => {
      const body = `<div id="region-main"><ul class="topics">
        <li id="section-0" class="section main" aria-label="General">
          <ul>${file(1, "Syllabus")}</ul>
        </li>
        <li id="section-3" class="section main" aria-label="Week 3">
          <ul>${file(2, "Slides")}</ul>
        </li>
      </ul></div>`

      for (const numbering of [SECTION_NUMBERING.COURSE, SECTION_NUMBERING.MOODLE]) {
        expect(await scanSections(`${courseLink}&section=3`, body, numbering)).toEqual([
          ["Syllabus", "General", 1],
          ["Slides", "Week 3", 4],
        ])
      }
    })

    it("never reports an invalid number when the page has no section element", async () => {
      const body = `<div id="region-main"><ul>${file(1, "Slides")}</ul></div>`

      for (const numbering of [SECTION_NUMBERING.COURSE, SECTION_NUMBERING.MOODLE]) {
        const sections = await scanSections(`${courseLink}&section=3`, body, numbering)
        expect(sections.map(([, , index]) => index)).toEqual([1])
      }
    })

    it("reports the general section that older versions show above the selected one", async () => {
      // Markup of Moodle 3.9 to 4.3
      const sections = await scanSections(
        `${courseLink}&section=3`,
        `${breadcrumb(`<li class="breadcrumb-item"><a href="${courseLink}&section=3" aria-current="page">Week 3</a></li>`)}
        <div id="region-main"><ul class="topics">
          <li id="section-0" class="section main" aria-labelledby="sectionid-10-title">
            <h3 id="sectionid-10-title" class="sectionname">General</h3>
            <ul>${file(1, "Syllabus")}</ul>
          </li>
          <li id="section-3" class="section main" aria-labelledby="sectionid-13-title">
            <h3 id="sectionid-13-title" class="sectionname">Week 3</h3>
            <ul>${file(2, "Lecture notes")}</ul>
          </li>
        </ul></div>`
      )

      expect(sections).toEqual([
        ["Syllabus", "General", 1],
        ["Lecture notes", "Week 3", 4],
      ])
    })

    it("reads the section title from the breadcrumb of Moodle 4.4", async () => {
      const sections = await scanSections(
        "https://moodle.example.edu/course/section.php?id=13",
        `${breadcrumb('<li class="breadcrumb-item"><span data-section-name-for="13"> Week 3 </span></li>')}
        <div id="region-main"><ul class="topics">
          <li id="section-3" class="section course-section main" data-id="13" data-number="3">
            <div class="course-section-header" data-for="section_title"></div>
            <ul>${file(2, "Lecture notes")}</ul>
          </li>
        </ul></div>`
      )

      expect(sections).toEqual([["Lecture notes", "Week 3", 4]])
    })

    it("reads the section title that Moodle 4.5 puts on the section and tells subsections apart", async () => {
      const sections = await scanSections(
        "https://moodle.example.edu/course/section.php?id=13",
        `${breadcrumb('<li class="breadcrumb-item"><span data-section-name-for="13">Theory &amp; Practice</span></li>')}
        <div id="region-main"><ul class="topics">
          <li id="section-3" class="section course-section main" data-id="13" data-number="3"
              data-sectionname="Theory &amp;amp; Practice">
            <div class="course-section-header" data-for="section_title"></div>
            <ul>
              ${file(2, "Lecture notes")}
              <li id="module-3" class="activity subsection modtype_subsection">
                <ul>
                  <li id="section-9" class="section course-section main delegated-section"
                      data-id="19" data-number="9" data-sectionname="Exercises">
                    <h3 class="sectionname">
                      <a href="https://moodle.example.edu/course/section.php?id=19">Exercises</a>
                    </h3>
                    <ul>${file(4, "Exercise sheet")}</ul>
                  </li>
                </ul>
              </li>
            </ul>
          </li>
        </ul></div>`
      )

      expect(sections).toEqual([
        ["Lecture notes", "Theory & Practice", 4],
        ["Exercise sheet", "Exercises", 10],
      ])
    })

    describe("course/view.php?id=42&section=3 in Moodle 4.4", () => {
      const body = `${breadcrumb("")}
        <div id="region-main"><ul class="topics">
          <li id="section-3" class="section course-section main" data-id="13" data-number="3">
            <div class="course-section-header" data-for="section_title"></div>
            <ul>${file(2, "Lecture notes")}</ul>
          </li>
        </ul></div>`
      const scanWithDocumentTitle = (documentTitle: string, selectedSection = 3) =>
        scanSections(`${courseLink}&section=${selectedSection}`, body, undefined, documentTitle)

      it("reads the section title from the document title", async () => {
        expect(
          await scanWithDocumentTitle(
            "Section: Theory &amp; Practice | Mathematical Foundations | MBM"
          )
        ).toEqual([["Lecture notes", "Theory & Practice", 4]])
      })

      it("does not depend on the wording of the label in front of the section title", async () => {
        expect(
          await scanWithDocumentTitle(
            "Abschnitt: Teil 2: Analysis | Mathematical Foundations | MBM"
          )
        ).toEqual([["Lecture notes", "Teil 2: Analysis", 4]])
        expect(
          await scanWithDocumentTitle("小节：第三周 | Mathematical Foundations | MBM")
        ).toEqual([["Lecture notes", "第三周", 4]])
      })

      it("uses the document title only for the section the page was opened for", async () => {
        const selectedSection = 2
        expect(
          await scanWithDocumentTitle(
            "Section: Week 2 | Mathematical Foundations | MBM",
            selectedSection
          )
        ).toEqual([["Lecture notes", "Mathematical Foundations", 4]])
      })

      it("keeps the course name where the document title does not name the section", async () => {
        const documentTitles = [
          "",
          "Course: Mathematical Foundations | MBM",
          "Week 3 | Mathematical Foundations | MBM",
          "Section: Week 3 | Another Course | MBM",
          "Section: Week 3 | Mathematical Foundations II | MBM",
        ]

        for (const documentTitle of documentTitles) {
          expect(await scanWithDocumentTitle(documentTitle)).toEqual([
            ["Lecture notes", "Mathematical Foundations", 4],
          ])
        }
      })
    })
  })
})

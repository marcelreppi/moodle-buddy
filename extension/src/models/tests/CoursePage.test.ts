import { DOMParser } from "linkedom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { SECTION_NUMBERING, SectionNumbering } from "@shared/sectionNumbering"
import { ExtensionStorage } from "types"
import ActivityPage from "../ActivityPage"
import CoursePage from "../CoursePage"
import { createMemoryPageStorage } from "../../tracking/tests/memoryPageStorage"
import { parseDocument } from "@shared/tests/parseDocument"
import { fileModule, sectionsOfResources } from "./moduleMarkup"

const courseLink = "https://moodle.example.edu/course/view.php?id=42"

function createDocument(body: string): Document {
  return parseDocument(`<html><body>${body}</body></html>`)
}

function createStorage(): Pick<ExtensionStorage, "options" | "courseData"> {
  return {
    options: defaultExtensionOptions,
    courseData: {
      [courseLink]: {
        seenResources: ["https://moodle.example.edu/existing.pdf"],
        newResources: [],
        seenActivities: ["https://moodle.example.edu/mod/assign/view.php?id=1"],
        newActivities: [],
      },
    },
  }
}

describe("CoursePage", () => {
  it("keeps course-only state off the activity crawler", () => {
    const activity = new ActivityPage(
      "https://moodle.example.edu/mod/assign/view.php?id=8",
      createDocument('<main id="region-main"></main>'),
      { ...defaultExtensionOptions }
    )

    expect("isTilesFormat" in activity).toBe(false)
  })

  it("does not overwrite stored data when the page has no main region", async () => {
    const storage = createStorage()
    const pageStorage = createMemoryPageStorage(storage)

    const course = new CoursePage(courseLink, createDocument("<p>Login required</p>"), {
      ...defaultExtensionOptions,
    })
    await course.scan(pageStorage)

    expect(course.isFirstScan).toBe(false)
    expect(storage.courseData[courseLink].seenResources).toEqual([
      "https://moodle.example.edu/existing.pdf",
    ])
  })

  it("persists a completed scan and remembers the items that are gone", async () => {
    const storage = createStorage()

    const course = new CoursePage(courseLink, createDocument('<main id="region-main"></main>'), {
      ...defaultExtensionOptions,
    })
    await course.scan(createMemoryPageStorage(storage))

    expect(storage.courseData[courseLink]).toEqual({
      seenResources: [],
      newResources: [],
      seenActivities: [],
      newActivities: [],
      missingResources: ["https://moodle.example.edu/existing.pdf"],
      missingActivities: ["https://moodle.example.edu/mod/assign/view.php?id=1"],
      lastModifiedHeaders: {},
    })
  })

  it("marks unseen resources and activities as new", async () => {
    const resourceLink = "https://moodle.example.edu/mod/resource/view.php?id=7"
    const activityLink = "https://moodle.example.edu/mod/assign/view.php?id=8"
    const storage = createStorage()
    storage.courseData[courseLink].seenResources = [resourceLink]
    storage.courseData[courseLink].seenActivities = []

    const document = createDocument(`
      <main id="region-main">
        <section id="section-1" aria-label="Week 1">
          <li id="module-1" class="activity resource">
            <a href="${resourceLink}"><span class="instancename">Lecture notes</span></a>
          </li>
          <li id="module-2" class="activity modtype_assign">
            <a href="${activityLink}"><span class="instancename">Assignment</span></a>
          </li>
        </section>
      </main>
    `)
    const course = new CoursePage(courseLink, document, { ...defaultExtensionOptions })

    await course.scan(createMemoryPageStorage(storage))

    expect(course.resources).toMatchObject([
      {
        href: resourceLink,
        name: "Lecture notes",
        section: "Week 1",
        isNew: false,
        isUpdated: false,
        resourceIndex: 1,
        sectionIndex: 1,
      },
    ])
    expect(course.activities).toMatchObject([
      {
        href: activityLink,
        name: "Assignment",
        section: "Week 1",
        activityType: "assign",
        isNew: true,
        resourceIndex: 1,
        sectionIndex: 1,
      },
    ])
  })

  describe("section numbers", () => {
    // The general section and section 2 have files, section 1 is empty
    const body = `
      <div id="region-main"><ul class="topics">
        <li id="section-0" class="section main" aria-label="General">
          <ul>${fileModule(1, "Syllabus")}</ul>
        </li>
        <li id="section-1" class="section main" aria-label="Week 1"><ul></ul></li>
        <li id="section-2" class="section main" aria-label="Week 2">
          <ul>${fileModule(2, "Slides")}</ul>
        </li>
      </ul></div>`

    async function scanSections(html: string, sectionNumbering?: SectionNumbering) {
      const course = new CoursePage(courseLink, createDocument(html), {
        ...defaultExtensionOptions,
      })
      await course.scan(
        createMemoryPageStorage({ options: defaultExtensionOptions, sectionNumbering })
      )
      return sectionsOfResources(course)
    }

    it("are the numbers Moodle gives the sections, counted from 1", async () => {
      expect(await scanSections(body, SECTION_NUMBERING.MOODLE)).toEqual([
        ["Syllabus", "General", 1],
        ["Slides", "Week 2", 3],
      ])
    })

    it("count the sections with content from 1 in the numbering of the course page", async () => {
      expect(await scanSections(body, SECTION_NUMBERING.COURSE)).toEqual([
        ["Syllabus", "General", 1],
        ["Slides", "Week 2", 2],
      ])
    })

    it("follow the options when no numbering is stored", async () => {
      const scanWith = async (prependSectionIndexToFolderName: boolean) => {
        const options = { ...defaultExtensionOptions, prependSectionIndexToFolderName }
        const course = new CoursePage(courseLink, createDocument(body), options)
        await course.scan(createMemoryPageStorage({ options }))
        return course.resources.map((r) => r.sectionIndex)
      }

      expect(await scanWith(true)).toEqual([1, 2])
      expect(await scanWith(false)).toEqual([1, 3])
    })

    it("count the sections where the page does not state the number of Moodle", async () => {
      // The tiles format loads its sections one by one and names them by their database id
      const tiles = `
        <div id="region-main">
          <div id="section-48231" aria-label="Week 1">${fileModule(1, "Syllabus")}</div>
          <div id="section-48240" aria-label="Week 2">${fileModule(2, "Slides")}</div>
        </div>`

      expect(await scanSections(tiles, SECTION_NUMBERING.MOODLE)).toEqual([
        ["Syllabus", "Week 1", 1],
        ["Slides", "Week 2", 2],
      ])
    })
  })

  it("only lists URL resources that point to a file", async () => {
    const icons = "https://moodle.example.edu/theme/image.php/boost"
    const url = (id: number, name: string, icon: string) => `
      <li id="module-${id}" class="activity url modtype_url">
        <a href="https://moodle.example.edu/mod/url/view.php?id=${id}">
          <img class="activityicon" src="${icons}/${icon}" />
          <span class="instancename">${name}</span>
        </a>
      </li>`
    const document = createDocument(`
      <main id="region-main">
        <section id="section-1" aria-label="Week 1">
          ${url(1, "Website on Moodle 3", "url/1/icon")}
          ${url(2, "Paper on Moodle 3", "core/1/f/pdf-24")}
          ${url(3, "Website on Moodle 4", "url/1/monologo?filtericon=1")}
          ${url(4, "Paper on Moodle 4", "core/1/f/pdf?filtericon=1")}
        </section>
      </main>
    `)
    const course = new CoursePage(courseLink, document, { ...defaultExtensionOptions })

    await course.scan(createMemoryPageStorage(createStorage()))

    expect(course.resources.map((r) => [r.type, r.name])).toEqual([
      ["url", "Paper on Moodle 3"],
      ["url", "Paper on Moodle 4"],
    ])
  })

  it("does not list a subsection as an activity", async () => {
    const fileLink = "https://moodle.example.edu/mod/resource/view.php?id=36"
    const pageLink = "https://moodle.example.edu/mod/page/view.php?id=37"
    const document = createDocument(`
      <main id="region-main">
        <ul>
          <li id="section-7" aria-label="Nested content">
            <ul>
              <li id="module-35" class="activity subsection modtype_subsection">
                <a href="https://moodle.example.edu/course/section.php?id=9">Nested materials</a>
                <ul>
                  <li id="section-8" aria-label="Nested materials">
                    <ul>
                      <li id="module-36" class="activity resource modtype_resource">
                        <a href="${fileLink}"><span class="instancename">Nested file</span></a>
                      </li>
                      <li id="module-37" class="activity modtype_page">
                        <a href="${pageLink}"><span class="instancename">Nested page</span></a>
                      </li>
                    </ul>
                  </li>
                </ul>
              </li>
            </ul>
          </li>
        </ul>
      </main>
    `)
    const course = new CoursePage(courseLink, document, { ...defaultExtensionOptions })

    await course.scan(createMemoryPageStorage(createStorage()))

    expect(course.resources.map((r) => [r.name, r.href, r.section])).toEqual([
      ["Nested file", fileLink, "Nested materials"],
    ])
    expect(course.activities.map((a) => [a.name, a.href, a.section])).toEqual([
      ["Nested page", pageLink, "Nested materials"],
    ])
  })
})

describe("CoursePage in the tiles format", () => {
  const origin = "https://moodle.example.edu"

  function tile(options: { section: number; sectionId: number; title: string; href?: string }) {
    const href = options.href === undefined ? "" : ` href="${options.href}"`
    const state = options.href === undefined ? "tile-restricted" : "tile-clickable"
    return `
      <li class="tile ${state}" id="tile-${options.section}" data-section="${options.section}"
          data-true-sectionid="${options.sectionId}">
        <a class="tile-link" data-section="${options.section}"${href}>
          <h3>${options.title}</h3>
        </a>
      </li>`
  }

  function createTilesDocument(tiles: string, head = ""): Document {
    return parseDocument(`
      <html>
        <head>
          <script>M.cfg = {"wwwroot":"${origin}","sesskey":"abc123","contextid":77};</script>
          ${head}
        </head>
        <body>
          <div id="region-main">
            <div id="format-tiles-multi-section-page"><ul class="tiles">${tiles}</ul></div>
          </div>
        </body>
      </html>
    `)
  }

  function sectionContent(sectionId: number): string {
    return `
      <li id="module-${sectionId}1" class="activity resource modtype_resource">
        <a href="${origin}/mod/resource/view.php?id=${sectionId}1">
          <span class="instancename">Slides ${sectionId}</span>
        </a>
      </li>
      <li id="module-${sectionId}2" class="activity modtype_quiz">
        <a href="${origin}/mod/quiz/view.php?id=${sectionId}2">
          <span class="instancename">Quiz ${sectionId}</span>
        </a>
      </li>`
  }

  /** Answers the request for a tile's content and records the requested section ids. */
  function mockTileRequests(failingSectionIds: number[] = []) {
    const requestedSectionIds: number[] = []
    const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
      const [{ args }] = JSON.parse(init.body)
      const sectionId: number = args.args[0].value
      requestedSectionIds.push(sectionId)
      if (failingSectionIds.includes(sectionId)) throw new TypeError("Failed to fetch")

      return { ok: true, json: async () => [{ data: { html: sectionContent(sectionId) } }] }
    })
    vi.stubGlobal("fetch", fetchMock)
    return { fetchMock, requestedSectionIds }
  }

  async function scan(document: Document): Promise<CoursePage> {
    const course = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await course.scan(createMemoryPageStorage(createStorage()))
    return course
  }

  beforeEach(() => {
    vi.stubGlobal("DOMParser", DOMParser)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("skips a tile without a link and still reads the other tiles", async () => {
    const { requestedSectionIds } = mockTileRequests()
    const document = createTilesDocument(
      tile({ section: 1, sectionId: 501, title: "Locked week" }) +
        tile({
          section: 2,
          sectionId: 502,
          title: "Week 2",
          href: `${origin}/course/section.php?id=502`,
        })
    )

    const course = await scan(document)

    expect(course.isTilesFormat).toBe(true)
    expect(requestedSectionIds).toEqual([502])
    expect(course.resources).toMatchObject([
      { href: `${origin}/mod/resource/view.php?id=5021`, name: "Slides 502", section: "Week 2" },
    ])
    expect(course.activities).toMatchObject([
      { href: `${origin}/mod/quiz/view.php?id=5022`, name: "Quiz 502", section: "Week 2" },
    ])
  })

  it("requests the section id of a tile that links to a section number", async () => {
    const { fetchMock, requestedSectionIds } = mockTileRequests()
    const document = createTilesDocument(
      tile({
        section: 3,
        sectionId: 503,
        title: "Week 3",
        href: `${origin}/course/view.php?id=42&section=3`,
      })
    )

    const course = await scan(document)

    expect(requestedSectionIds).toEqual([503])
    expect(fetchMock.mock.calls[0][0]).toBe(
      `${origin}/lib/ajax/service.php?sesskey=abc123&info=core_get_fragment`
    )
    expect(course.resources.map((resource) => resource.name)).toEqual(["Slides 503"])
  })

  it("reads the section id from the link when the tile does not declare one", async () => {
    const { requestedSectionIds } = mockTileRequests()
    const document = createTilesDocument(`
      <li class="tile"><a class="tile-link" href="/course/section.php?id=504"><h3>Week 4</h3></a></li>
      <li class="tile"><a class="tile-link" href="${origin}/course/view.php?id=42&sectionid=505"><h3>Week 5</h3></a></li>
      <li class="tile"><a class="tile-link" href="${origin}/course/view.php?id=42&section=6"><h3>Week 6</h3></a></li>
      <li class="tile"><a class="tile-link" href="http://"><h3>Broken</h3></a></li>
    `)

    const course = await scan(document)

    // A course id is never used as a section id
    expect(requestedSectionIds.sort()).toEqual([504, 505])
    expect(course.resources.map((resource) => resource.name).sort()).toEqual([
      "Slides 504",
      "Slides 505",
    ])
  })

  it("keeps the content of the other tiles when one request fails", async () => {
    mockTileRequests([502])
    const document = createTilesDocument(
      tile({
        section: 2,
        sectionId: 502,
        title: "Week 2",
        href: `${origin}/course/section.php?id=502`,
      }) +
        tile({
          section: 3,
          sectionId: 503,
          title: "Week 3",
          href: `${origin}/course/section.php?id=503`,
        })
    )

    const course = await scan(document)

    expect(course.resources.map((resource) => resource.name)).toEqual(["Slides 503"])
  })

  it("finds the session key in the logout link and the context in the body class", async () => {
    const { fetchMock, requestedSectionIds } = mockTileRequests()
    const document = parseDocument(`
      <html>
        <body class="format-tiles context-88">
          <a href="/login/logout.php?sesskey=xyz789">Log out</a>
          <div id="region-main">
            <div id="format-tiles-multi-section-page"><ul class="tiles">
              ${tile({ section: 2, sectionId: 502, title: "Week 2", href: `${origin}/course/section.php?id=502` })}
            </ul></div>
          </div>
        </body>
      </html>
    `)

    await scan(document)

    expect(requestedSectionIds).toEqual([502])
    expect(fetchMock.mock.calls[0][0]).toContain("sesskey=xyz789")
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)[0].args.contextid).toBe(88)
  })

  it("preserves repeated pluginfile links and deterministic tile order when AJAX responses resolve out of order", async () => {
    const repeatedFile = `${origin}/pluginfile.php/10/mod_label/intro/shared.pdf`
    const uniqueFile = `${origin}/pluginfile.php/10/mod_label/intro/notes.pdf`
    const resolvers = new Map<number, (html: string) => void>()

    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: { body: string }) => {
        const [{ args }] = JSON.parse(init.body)
        const sectionId: number = args.args[0].value
        return new Promise((resolve) => {
          resolvers.set(sectionId, (html: string) =>
            resolve({ ok: true, json: async () => [{ data: { html } }] })
          )
        })
      })
    )

    const document = createTilesDocument(
      tile({
        section: 1,
        sectionId: 501,
        title: "Week 1",
        href: `${origin}/course/section.php?id=501`,
      }) +
        tile({
          section: 2,
          sectionId: 502,
          title: "Week 2",
          href: `${origin}/course/section.php?id=502`,
        })
    )

    const scanPromise = scan(document)
    await vi.waitFor(() => {
      expect(resolvers.size).toBe(2)
    })

    // Resolve Week 2 before Week 1
    resolvers.get(502)?.(`
      <li id="module-5021" class="activity modtype_label">
        <a href="${repeatedFile}">Shared again</a>
        <a href="${uniqueFile}">Notes</a>
      </li>
    `)
    resolvers.get(501)?.(`
      <li id="module-5011" class="activity modtype_label">
        <a href="${repeatedFile}">Shared</a>
      </li>
    `)

    const course = await scanPromise
    expect(
      course.resources.map((resource) => [resource.href, resource.section, resource.resourceIndex])
    ).toEqual([
      [repeatedFile, "Week 1", 1],
      [repeatedFile, "Week 2", 2],
      [uniqueFile, "Week 2", 3],
    ])
  })

  it("preserves previously injected tile content when a later rescan fails for one tile", async () => {
    const document = createTilesDocument(
      tile({
        section: 1,
        sectionId: 501,
        title: "Week 1",
        href: `${origin}/course/section.php?id=501`,
      }) +
        tile({
          section: 2,
          sectionId: 502,
          title: "Week 2",
          href: `${origin}/course/section.php?id=502`,
        })
    )
    const storage = createMemoryPageStorage(createStorage())

    mockTileRequests([])
    const firstScan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await firstScan.scan(storage)
    expect(firstScan.resources.map((resource) => resource.name)).toEqual([
      "Slides 501",
      "Slides 502",
    ])

    // Tile 502 fails on rescan; its previously injected wrapper must stay intact
    mockTileRequests([502])
    const rescan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await rescan.scan(storage)
    expect(rescan.resources.map((resource) => [resource.name, resource.isReappeared])).toEqual([
      ["Slides 501", false],
      ["Slides 502", false],
    ])
  })

  it("keeps legitimate modules inside nested section-* elements within a tile fragment", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => [
          {
            data: {
              html: `
                <div id="section-nested-box">
                  <li id="module-901" class="activity resource modtype_resource">
                    <a href="${origin}/mod/resource/view.php?id=901">
                      <span class="instancename">Nested Slides</span>
                    </a>
                  </li>
                </div>
              `,
            },
          },
        ],
      }))
    )

    const document = createTilesDocument(
      tile({
        section: 1,
        sectionId: 501,
        title: "Week 1",
        href: `${origin}/course/section.php?id=501`,
      })
    )

    const course = await scan(document)
    expect(course.resources.map((resource) => resource.name)).toEqual(["Nested Slides"])
  })

  it("does not mutate cached tile wrappers when a module is temporarily rendered live", async () => {
    const document = createTilesDocument(
      tile({
        section: 1,
        sectionId: 501,
        title: "Week 1",
        href: `${origin}/course/section.php?id=501`,
      })
    )
    const storage = createMemoryPageStorage(createStorage())

    // 1. Initial scan caches section 501 in the hidden tiles container
    mockTileRequests([])
    const firstScan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await firstScan.scan(storage)
    expect(firstScan.resources.map((resource) => resource.name)).toEqual(["Slides 501"])

    // 2. User opens tile 501 so module-5011 is also rendered live, while tile fetch fails
    const liveSection = document.createElement("div")
    liveSection.id = "live-open-tile"
    liveSection.innerHTML = sectionContent(501)
    document.getElementById("region-main")?.appendChild(liveSection)

    mockTileRequests([501])
    const openTileScan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await openTileScan.scan(storage)
    expect(openTileScan.resources.map((resource) => resource.name)).toEqual(["Slides 501"])

    // 3. User closes tile 501 and tile fetch still fails: cached wrapper must still have Slides 501
    liveSection.remove()
    const closedTileScan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await closedTileScan.scan(storage)
    expect(closedTileScan.resources.map((resource) => resource.name)).toEqual(["Slides 501"])
  })

  it("drops cached tile wrappers for tiles that are no longer accessible", async () => {
    const document = createTilesDocument(
      tile({
        section: 1,
        sectionId: 501,
        title: "Week 1",
        href: `${origin}/course/section.php?id=501`,
      }) +
        tile({
          section: 2,
          sectionId: 502,
          title: "Week 2",
          href: `${origin}/course/section.php?id=502`,
        })
    )
    const storage = createMemoryPageStorage(createStorage())

    mockTileRequests([])
    const firstScan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await firstScan.scan(storage)
    expect(firstScan.resources.map((resource) => resource.name)).toEqual([
      "Slides 501",
      "Slides 502",
    ])

    // Tile 502 becomes restricted (loses its link)
    document.querySelector("#tile-2 a.tile-link")?.removeAttribute("href")
    const rescan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await rescan.scan(storage)
    expect(rescan.resources.map((resource) => resource.name)).toEqual(["Slides 501"])

    // Removing all tile anchors entirely also prunes the cached container
    document.querySelectorAll("a.tile-link").forEach((anchor) => anchor.remove())
    const emptyRescan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await emptyRescan.scan(storage)
    expect(emptyRescan.resources).toEqual([])
  })

  it("clears cached tile content when a rescan succeeds with empty HTML", async () => {
    const document = createTilesDocument(
      tile({
        section: 1,
        sectionId: 501,
        title: "Week 1",
        href: `${origin}/course/section.php?id=501`,
      })
    )
    const storage = createMemoryPageStorage(createStorage())

    mockTileRequests([])
    const firstScan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await firstScan.scan(storage)
    expect(firstScan.resources.map((resource) => resource.name)).toEqual(["Slides 501"])

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => [{ data: { html: "" } }] }))
    )
    const clearedScan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await clearedScan.scan(storage)
    expect(clearedScan.resources).toEqual([])
  })

  it("deduplicates live and injected tile modules matched by li[id^='module-'] without an activity class", async () => {
    const fileUrl = `${origin}/pluginfile.php/10/mod_label/intro/notes.pdf`
    const labelMarkup = `
      <li id="module-52" class="modtype_label">
        <a href="${fileUrl}">notes.pdf</a>
      </li>
    `
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => [{ data: { html: labelMarkup } }] }))
    )

    const document = createTilesDocument(
      tile({
        section: 1,
        sectionId: 501,
        title: "Week 1",
        href: `${origin}/course/section.php?id=501`,
      })
    )
    const liveContainer = document.createElement("ul")
    liveContainer.innerHTML = labelMarkup
    document.getElementById("region-main")?.appendChild(liveContainer)

    const course = await scan(document)
    expect(course.resources.map((resource) => [resource.href, resource.resourceIndex])).toEqual([
      [fileUrl, 1],
    ])
  })

  it("deduplicates child modules and summary links inside a duplicate subsection without dropping unique descendants", async () => {
    const summaryUrl = `${origin}/pluginfile.php/10/mod_subsection/intro/overview.pdf`
    const firstHref = `${origin}/mod/resource/view.php?id=801`
    const secondHref = `${origin}/mod/resource/view.php?id=802`
    const liveSubsection = `
      <li id="module-800" class="activity modtype_subsection">
        <div class="summary"><a href="${summaryUrl}">Overview</a></div>
        <ul>
          <li id="module-801" class="activity resource modtype_resource">
            <a href="${firstHref}"><span class="instancename">First file</span></a>
          </li>
        </ul>
      </li>
    `
    const fetchedSubsection = `
      <li id="module-800" class="activity modtype_subsection">
        <div class="summary"><a href="${summaryUrl}">Overview</a></div>
        <ul>
          <li id="module-801" class="activity resource modtype_resource">
            <a href="${firstHref}"><span class="instancename">First file</span></a>
          </li>
          <li id="module-802" class="activity resource modtype_resource">
            <a href="${secondHref}"><span class="instancename">Second file</span></a>
          </li>
        </ul>
      </li>
    `
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => [{ data: { html: fetchedSubsection } }] }))
    )

    const document = createTilesDocument(
      tile({
        section: 1,
        sectionId: 501,
        title: "Week 1",
        href: `${origin}/course/section.php?id=501`,
      })
    )
    const liveContainer = document.createElement("ul")
    liveContainer.innerHTML = liveSubsection
    document.getElementById("region-main")?.appendChild(liveContainer)

    const course = await scan(document)
    expect(course.resources.map((resource) => [resource.name, resource.resourceIndex])).toEqual([
      ["First file", 1],
      ["Second file", 2],
      ["overview.pdf", 3],
    ])
  })

  it("keeps deterministic tile order when a later tile is expanded live in the DOM", async () => {
    const document = createTilesDocument(
      tile({
        section: 1,
        sectionId: 501,
        title: "Week 1",
        href: `${origin}/course/section.php?id=501`,
      }) +
        tile({
          section: 2,
          sectionId: 502,
          title: "Week 2",
          href: `${origin}/course/section.php?id=502`,
        })
    )
    const storage = createMemoryPageStorage(createStorage())
    mockTileRequests([])

    // Closed tiles -> [Week 1, Week 2]
    const closedScan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await closedScan.scan(storage)
    expect(closedScan.resources.map((resource) => [resource.name, resource.resourceIndex])).toEqual(
      [
        ["Slides 501", 1],
        ["Slides 502", 2],
      ]
    )

    // Expanding Week 2 in the live DOM must keep [Week 1, Week 2] order and indices
    const openWeek2 = document.createElement("ul")
    openWeek2.id = "open-week-2"
    openWeek2.innerHTML = sectionContent(502)
    document
      .getElementById("region-main")
      ?.insertBefore(openWeek2, document.getElementById("region-main")!.firstChild)

    const expandedScan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await expandedScan.scan(storage)
    expect(
      expandedScan.resources.map((resource) => [resource.name, resource.resourceIndex])
    ).toEqual([
      ["Slides 501", 1],
      ["Slides 502", 2],
    ])
  })

  it("uses updated live tile content in deterministic tile order when a rescan fetch fails", async () => {
    const oldFile = `${origin}/pluginfile.php/10/mod_label/intro/old.pdf`
    const currentFile = `${origin}/pluginfile.php/10/mod_label/intro/current.pdf`
    const addedFile = `${origin}/pluginfile.php/10/mod_label/intro/added.pdf`

    const document = createTilesDocument(
      tile({
        section: 1,
        sectionId: 501,
        title: "Week 1",
        href: `${origin}/course/section.php?id=501`,
      }) +
        tile({
          section: 2,
          sectionId: 502,
          title: "Week 2",
          href: `${origin}/course/section.php?id=502`,
        })
    )
    const storage = createMemoryPageStorage(createStorage())

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: { body: string }) => {
        const [{ args }] = JSON.parse(init.body)
        const sectionId: number = args.args[0].value
        const html =
          sectionId === 501
            ? sectionContent(501)
            : `<li id="module-5021" class="activity modtype_label"><a href="${oldFile}">Old</a></li>`
        return { ok: true, json: async () => [{ data: { html } }] }
      })
    )

    const initialScan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await initialScan.scan(storage)
    expect(initialScan.resources.map((resource) => resource.name)).toEqual([
      "Slides 501",
      "old.pdf",
    ])

    // Tile 502 is expanded live with updated links while AJAX fetch fails
    const liveSection = document.createElement("li")
    liveSection.className = "section main"
    liveSection.setAttribute("data-sectionid", "502")
    liveSection.innerHTML = `
      <li id="module-5021" class="activity modtype_label">
        <a href="${currentFile}">Current</a>
        <a href="${addedFile}">Added</a>
      </li>
    `
    document
      .getElementById("region-main")
      ?.insertBefore(liveSection, document.getElementById("region-main")!.firstChild)

    mockTileRequests([502])
    const failedRescan = new CoursePage(courseLink, document, { ...defaultExtensionOptions })
    await failedRescan.scan(storage)
    expect(
      failedRescan.resources.map((resource) => [resource.name, resource.resourceIndex])
    ).toEqual([
      ["Slides 501", 1],
      ["current.pdf", 2],
      ["added.pdf", 3],
    ])
  })

  it("suppresses duplicate live section summaries matched by data-sectionid while preserving intentional repetitions", async () => {
    const summaryFile = `${origin}/pluginfile.php/10/course/section/501/guide.pdf`
    const sectionHtml = `
      <div class="summary">
        <a href="${summaryFile}">Guide once</a>
        <a href="${summaryFile}">Guide twice</a>
      </div>
      ${sectionContent(501)}
    `

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => [{ data: { html: sectionHtml } }] }))
    )

    const document = createTilesDocument(
      tile({
        section: 1,
        sectionId: 501,
        title: "Week 1",
        href: `${origin}/course/section.php?id=501`,
      })
    )
    const liveSection = document.createElement("li")
    liveSection.className = "section main"
    liveSection.setAttribute("data-sectionid", "501")
    liveSection.innerHTML = sectionHtml
    document.getElementById("region-main")?.appendChild(liveSection)

    const course = await scan(document)
    expect(course.resources.map((resource) => [resource.name, resource.resourceIndex])).toEqual([
      ["Slides 501", 1],
      ["guide.pdf", 2],
      ["guide.pdf", 3],
    ])
  })
})

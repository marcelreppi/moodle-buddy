/**
 * Moodle version matrix: runs the page models against pages captured from real Moodle
 * installations (test/moodle-matrix/fixtures) and checks that they find exactly what was
 * seeded there. See docs/moodle-compatibility.md.
 */
import { writeFileSync } from "node:fs"
import { parseHTML } from "linkedom"
import { afterAll, describe, expect, it } from "vitest"

import { getPageFromBodyId, getSupportedPage } from "@/content-scripts/detector"
import ActivityPage from "@/models/ActivityPage"
import CoursePage from "@/models/CoursePage"
import MoodlePage from "@/models/MoodlePage"
import SectionPage from "@/models/SectionPage"
import { createMemoryPageStorage } from "@/tracking/pageStorage"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import {
  getDownloadButton,
  getDownloadIdTag,
  getQuerySelector,
  parseCourseLink,
  parsePageLink,
} from "@shared/parser"
import { ExtensionOptions, FolderResource, SectionNumbering } from "types"

import { Check, findKnownIssue } from "./knownIssues"
import {
  ExpectedContent,
  Manifest,
  SITE_ORIGIN,
  SeedCourse,
  capturedVersions,
  expectedContent,
  expectedModuleFiles,
  loadEnrolledCourses,
  loadManifest,
  loadPage,
  sectionWithSubsections,
  seedCourse,
  seededModule,
  visibleSectionKeys,
} from "./seed"

interface ResultRow {
  version: string
  theme: string
  page: string
  check: Check
  status: "pass" | "expected failure"
  issue?: string
  summary?: string
}

const results: ResultRow[] = []

afterAll(() => {
  // Read by scripts/moodle-matrix/matrix.mjs to render the table in the documentation.
  if (process.env.MOODLE_MATRIX_REPORT) {
    writeFileSync(process.env.MOODLE_MATRIX_REPORT, JSON.stringify(results, null, 2))
  }
})

/** Moodle links some files with a download flag; the file is the same with and without it. */
function withoutQuery(href: string): string {
  return href.replace(/\?forcedownload=1$/, "")
}

/**
 * Web services return names the way they are printed into HTML: "&amp;" up to Moodle 5.0,
 * "&#38;" since 5.1.
 */
function decodeEntities(text: unknown): string {
  return String(text)
    .replace(/&#(\d+);/g, (match, code) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&")
}

/** Runs a scan once and hands the result to every check of a page. */
function once<T>(create: () => Promise<T>): () => Promise<T> {
  let result: Promise<T> | undefined
  return () => (result ??= create())
}

function parse(html: string): Document {
  const { document } = parseHTML(html)
  // linkedom starts a new text node at every character reference ("A &amp; B" becomes three
  // nodes), a browser does not. Merging them gives the tree the content scripts work on.
  document.normalize()
  return document as unknown as Document
}

/** The model the course content script picks for a URL (see content-scripts/coursePage.ts). */
function createCourseModel(href: string, document: Document, options: ExtensionOptions) {
  const url = new URL(href)
  const isCourseSection =
    url.pathname.endsWith("/course/section.php") ||
    url.searchParams.has("section") ||
    url.searchParams.has("sectionid")
  return isCourseSection
    ? new SectionPage(parsePageLink(href), document, options)
    : new CoursePage(parseCourseLink(href), document, options)
}

async function scan<T extends MoodlePage>(
  page: T,
  options: ExtensionOptions,
  sectionNumbering?: SectionNumbering
): Promise<T> {
  await page.scan(createMemoryPageStorage({ options, sectionNumbering }))
  return page
}

for (const version of capturedVersions()) {
  const manifest = loadManifest(version.id)

  // Parsing a full page can take a while on a busy machine.
  describe(`Moodle ${version.id}`, { timeout: 30_000 }, () => {
    it("lists the seeded courses in the course overview web service", () => {
      const courses = loadEnrolledCourses(version.id)

      expect(
        courses.map((c) => [decodeEntities(c.fullname), c.shortname, c.viewurl]).sort()
      ).toEqual(
        (["topics", "weeks", "paged"] as const)
          .map((key) => [
            seedCourse(key).fullname,
            seedCourse(key).shortname,
            `${SITE_ORIGIN}/course/view.php?id=${manifest.courses[key].id}`,
          ])
          .sort()
      )
      for (const course of courses) {
        expect(getSupportedPage(String(course.viewurl))).toBe("course")
      }
    })

    // Boost everywhere; Classic where the version still ships it (up to 5.2).
    for (const theme of Object.keys(manifest.pages)) {
      describe(theme, () => {
        const pages = manifest.pages[theme]

        /** Registers one assertion, as an expected failure if it is a known issue. */
        function check(page: string, name: Check, assertion: () => void | Promise<void>) {
          const issue = findKnownIssue({ version: version.id, theme, page }, name)
          results.push({
            version: version.id,
            theme,
            page,
            check: name,
            status: issue ? "expected failure" : "pass",
            issue: issue?.id,
            summary: issue?.summary,
          })
          if (issue) {
            it.fails(`${name} (known issue: ${issue.id})`, assertion)
          } else {
            it(name, assertion)
          }
        }

        /** A fixture exists when the page was available in this version. */
        function captured(page: string) {
          return pages[page]?.status === 200
        }

        function urlOf(page: string) {
          return SITE_ORIGIN + pages[page].path
        }

        // --- Dashboard ---------------------------------------------------------------

        for (const page of ["dashboard", "my-courses"]) {
          if (!captured(page)) continue

          describe(page, () => {
            const document = parse(loadPage(version.id, theme, page))

            check(page, "page type", () => {
              expect(document.querySelector("#region-main")).not.toBeNull()
              expect(getSupportedPage(urlOf(page))).toBe("dashboard")
              expect(getPageFromBodyId(document.body.id)).toBe("dashboard")
            })

            // The course cards are loaded by JavaScript into this block. Before Moodle 4.0
            // it is on the dashboard, since then on the "My courses" page.
            const hostsOverview = page === "my-courses" || !captured("my-courses")
            if (hostsOverview) {
              check(page, "course overview", () => {
                const overview = document.querySelector(
                  "#region-main [data-region='myoverview'], [data-region='myoverview']"
                )
                expect(overview).not.toBeNull()
                expect(document.querySelector("[data-region='courses-view']")).not.toBeNull()
              })
            }
          })
        }

        // --- Course and section pages ------------------------------------------------

        interface CoursePageCase {
          page: string
          course: SeedCourse["key"]
          /** Sections whose activities are on the page. */
          sections: string[]
          /** Sections whose summary is on the page. */
          summaries?: string[]
          isSection: boolean
        }

        const visible = (course: SeedCourse["key"]) => visibleSectionKeys(manifest, course)
        const courseCases: CoursePageCase[] = [
          {
            page: "course-topics",
            course: "topics",
            sections: visible("topics"),
            isSection: false,
          },
          { page: "course-weeks", course: "weeks", sections: visible("weeks"), isSection: false },
          {
            // One section per page: the course page shows the general section in full and
            // only the summaries of the others.
            page: "course-paged",
            course: "paged",
            sections: ["general"],
            summaries: visible("paged"),
            isSection: false,
          },
          ...["files", "folders", "activities"].map((key) => ({
            page: `section-paged-${key}`,
            course: "paged" as const,
            sections: sectionWithSubsections(manifest, "paged", key),
            isSection: true,
          })),
          {
            page: "section-topics-nested",
            course: "topics",
            sections: sectionWithSubsections(manifest, "topics", "nested"),
            isSection: true,
          },
          {
            page: "section-topics-subsection",
            course: "topics",
            sections: ["subsection"],
            isSection: true,
          },
        ]

        for (const testCase of courseCases) {
          const { page, course } = testCase
          if (!captured(page)) continue

          describe(page, () => {
            const html = loadPage(version.id, theme, page)
            // Before Moodle 4.0 the general section stays on top of every single-section page.
            const showsGeneral = testCase.isSection && html.includes('id="section-0"')
            const sections = showsGeneral ? ["general", ...testCase.sections] : testCase.sections
            const expected = expectedContent(
              manifest,
              course,
              sections,
              testCase.summaries ?? sections
            )
            const model = once(() =>
              scan(createCourseModel(urlOf(page), parse(html), { ...defaultExtensionOptions }), {
                ...defaultExtensionOptions,
              })
            )

            check(page, "page type", () => {
              expect(parse(html).querySelector("#region-main")).not.toBeNull()
              expect(getSupportedPage(urlOf(page))).toBe("course")
              expect(getPageFromBodyId(parse(html).body.id)).toBe("course")
              const created = createCourseModel(urlOf(page), parse(html), defaultExtensionOptions)
              expect(created instanceof SectionPage).toBe(testCase.isSection)
            })

            check(page, "course name", async () => {
              expect((await model()).name).toBe(seedCourse(course).fullname)
            })

            check(page, "course shortcut", async () => {
              // Not every theme prints the short name. Where it is missing there is nothing
              // to find. A course page can print it anywhere, a page that shows a single
              // section only in the breadcrumb.
              const document = parse(html)
              const printedIn = testCase.isSection
                ? document.querySelector("#page-navbar")
                : document.body
              const printed = printedIn?.textContent?.includes(seedCourse(course).shortname)
              expect((await model()).shortcut).toBe(
                printed ? seedCourse(course).shortname : "Unknown Shortcut"
              )
            })

            checkContent(page, expected, model)

            check(page, "images", async () => {
              // Images in text are only offered when the user turned the option on.
              const hrefs = async (options: ExtensionOptions) =>
                (
                  await scan(createCourseModel(urlOf(page), parse(html), options), options)
                ).resources
                  .filter((r) => r.type === "pluginfile")
                  .map((r) => withoutQuery(r.href))
              const off = await hrefs({ ...defaultExtensionOptions })
              const on = await hrefs({ ...defaultExtensionOptions, includeImage: true })

              for (const image of expected.images) {
                expect(off).not.toContain(image.href)
                expect(on).toContain(image.href)
              }
              expect(on.length - off.length).toBe(expected.images.length)
            })

            check(page, "sections", async () => {
              const scanned = await model()
              const all = [...scanned.resources, ...scanned.activities]
              const seeded = [
                ...expected.files,
                ...expected.folders,
                ...expected.urls,
                ...expected.embedded,
                ...expected.activities,
              ]

              const find = (e: { name: string; href: string }) =>
                all.find((r) => withoutQuery(r.href) === e.href && r.name === e.name)

              // Every seeded item is reported in the section it was put in.
              expect(Object.fromEntries(seeded.map((e) => [e.key, find(e)?.section]))).toEqual(
                Object.fromEntries(seeded.map((e) => [e.key, e.section]))
              )

              // Section numbers: every item carries the number Moodle gives its section,
              // counted from 1.
              expect(Object.fromEntries(seeded.map((e) => [e.key, find(e)?.sectionIndex]))).toEqual(
                Object.fromEntries(seeded.map((e) => [e.key, e.sectionNum + 1]))
              )

              // In the numbering of the course page, which users of version 1.59 keep, items
              // of one section share a number, and the numbers follow the order of the
              // sections in the course.
              const counted = await scan(
                createCourseModel(urlOf(page), parse(html), { ...defaultExtensionOptions }),
                { ...defaultExtensionOptions },
                "course"
              )
              const countedItems = [...counted.resources, ...counted.activities]
              const numbers = new Map<number, Set<number>>()
              for (const e of seeded) {
                const item = countedItems.find(
                  (r) => withoutQuery(r.href) === e.href && r.name === e.name
                )
                if (!item) continue
                numbers.set(
                  e.sectionNum,
                  (numbers.get(e.sectionNum) ?? new Set()).add(item.sectionIndex)
                )
              }
              const ordered = Array.from(numbers.entries()).sort(([a], [b]) => a - b)
              for (const [, indices] of ordered) expect(indices.size).toBe(1)
              const sequence = ordered.map(([, indices]) => Array.from(indices)[0])
              expect(sequence).toEqual([...sequence].sort((a, b) => a - b))
              expect(new Set(sequence).size).toBe(sequence.length)
              expect(sequence.every((number) => number >= 1)).toBe(true)
            })
          })
        }

        /** The checks shared by every page that lists course content. */
        function checkContent(
          page: string,
          expected: ExpectedContent,
          model: () => Promise<MoodlePage>
        ) {
          check(page, "files", async () => {
            const found = (await model()).resources.filter((r) => r.type === "file")
            expect(found.map((r) => ({ name: r.name, href: r.href }))).toEqual(
              expected.files.map((e) => ({ name: e.name, href: e.href }))
            )
          })

          check(page, "folders", async () => {
            const found = (await model()).resources.filter((r) => r.type === "folder")
            expect(
              found.map((r) => ({
                name: r.name,
                href: r.href,
                isInline: (r as FolderResource).isInline,
              }))
            ).toEqual(
              expected.folders.map((e) => ({ name: e.name, href: e.href, isInline: e.isInline }))
            )
          })

          check(page, "url resources", async () => {
            const found = (await model()).resources.filter((r) => r.type === "url")
            expect(found.map((r) => ({ name: r.name, href: r.href }))).toEqual(
              expected.urls.map((e) => ({ name: e.name, href: e.href }))
            )
          })

          check(page, "embedded files", async () => {
            const found = (await model()).resources.filter((r) => r.type === "pluginfile")
            const byName = (a: { name: string }, b: { name: string }) =>
              a.name.localeCompare(b.name)
            expect(
              found.map((r) => ({ name: r.name, href: withoutQuery(r.href) })).sort(byName)
            ).toEqual(expected.embedded.map((e) => ({ name: e.name, href: e.href })).sort(byName))
          })

          check(page, "activities", async () => {
            const found = (await model()).activities
            expect(
              found.map((a) => ({ name: a.name, href: a.href, activityType: a.activityType }))
            ).toEqual(
              expected.activities.map((e) => ({
                name: e.name,
                href: e.href,
                activityType: e.activityType,
              }))
            )
          })

          check(page, "hidden content", async () => {
            const scanned = await model()
            const all = [...scanned.resources, ...scanned.activities]
            for (const item of expected.inaccessible) {
              expect(all.map((r) => r.name)).not.toContain(item.name)
              expect(all.filter((r) => r.href.match(new RegExp(`[?&]id=${item.cmid}\\b`)))).toEqual(
                []
              )
            }
          })
        }

        // --- Resources overview ------------------------------------------------------

        if (
          captured("resources-index") &&
          pages["resources-index"].path.includes("/course/resources.php")
        ) {
          describe("resources-index", () => {
            const page = "resources-index"
            const html = loadPage(version.id, theme, page)
            const all = expectedContent(manifest, "topics", visibleSectionKeys(manifest, "topics"))
            const model = once(() =>
              scan(createCourseModel(urlOf(page), parse(html), { ...defaultExtensionOptions }), {
                ...defaultExtensionOptions,
              })
            )

            check(page, "page type", () => {
              expect(getSupportedPage(urlOf(page))).toBe("course")
              expect(getPageFromBodyId(parse(html).body.id)).toBe("course")
            })

            // The overview is a flat table of resources: every file and folder is linked
            // to its own page, there are no inline folders and no activities.
            check(page, "files", async () => {
              const found = (await model()).resources.filter((r) => r.type === "file")
              expect(found.map((r) => ({ name: r.name, href: r.href }))).toEqual(
                all.files.map((e) => ({ name: e.name, href: e.href }))
              )
            })

            check(page, "folders", async () => {
              const found = (await model()).resources.filter((r) => r.type === "folder")
              expect(found.map((r) => r.name)).toEqual(all.folders.map((e) => e.name))
            })

            check(page, "hidden content", async () => {
              const scanned = await model()
              const found = [...scanned.resources, ...scanned.activities]
              for (const item of all.inaccessible) {
                expect(found.map((r) => r.name)).not.toContain(item.name)
              }
            })
          })
        }

        // --- Folder page -------------------------------------------------------------

        // A folder page is not scanned by a content script. The downloader fetches it and
        // reads the archive button or the file links from it (see downloader.ts).
        if (captured("activity-folder")) {
          describe("activity-folder", () => {
            const page = "activity-folder"
            const document = parse(loadPage(version.id, theme, page))
            const { module } = seededModule(manifest, "topics", "folder-page")

            check(page, "folder download", () => {
              expect(getDownloadButton(document.body as HTMLElement)).not.toBeNull()
              expect(getDownloadIdTag(document.body as HTMLElement)?.getAttribute("value")).toBe(
                String(module.cmid)
              )
            })

            check(page, "embedded files", () => {
              const links = Array.from(
                document.querySelectorAll<HTMLAnchorElement>(
                  getQuerySelector("pluginfile", defaultExtensionOptions)
                )
              )
              expect(links.map((a) => withoutQuery(a.href)).sort()).toEqual(
                expectedModuleFiles(manifest, "topics", "folder-page", ["files"])
                  .map((e) => e.href)
                  .sort()
              )
            })
          })
        }

        // --- Activity pages ----------------------------------------------------------

        const activityCases = [
          {
            page: "activity-assign",
            module: "assign",
            // Task files handed out by the teacher and the student's own submission.
            files: ["introAttachments", "submission"] as const,
          },
          { page: "activity-page", module: "page", files: ["files"] as const },
        ]

        for (const { page, module, files } of activityCases) {
          if (!captured(page)) continue

          describe(page, () => {
            const html = loadPage(version.id, theme, page)
            const expectedFiles = expectedModuleFiles(manifest, "topics", module, [...files])
            const model = once(() =>
              scan(
                new ActivityPage(parsePageLink(urlOf(page)), parse(html), {
                  ...defaultExtensionOptions,
                }),
                { ...defaultExtensionOptions }
              )
            )

            check(page, "page type", () => {
              expect(parse(html).querySelector("#region-main")).not.toBeNull()
              expect(getSupportedPage(urlOf(page))).toBe("activity")
              expect(getPageFromBodyId(parse(html).body.id)).toBe("activity")
              expect(urlOf(page)).toBe(
                `${SITE_ORIGIN}/mod/${seededModule(manifest, "topics", module).def.type}/view.php?id=${
                  seededModule(manifest, "topics", module).module.cmid
                }`
              )
            })

            check(page, "course name", async () => {
              expect((await model()).name).toBe(seedCourse("topics").fullname)
            })

            check(page, "course shortcut", async () => {
              expect((await model()).shortcut).toBe(seedCourse("topics").shortname)
            })

            check(page, "sections", async () => {
              // An activity page does not say which section it is in. The course page does.
              const courseLink = urlOf("course-topics")
              const coursePage = () => parse(loadPage(version.id, theme, "course-topics"))
              const { sectionKey } = seededModule(manifest, "topics", module).module
              const section = manifest.courses.topics.sections.find((s) => s.key === sectionKey)
              const activityLink = parsePageLink(urlOf(page))

              for (const numbering of ["moodle", "course"] as const) {
                const course = new CoursePage(courseLink, coursePage(), {
                  ...defaultExtensionOptions,
                })
                await course.scan(
                  createMemoryPageStorage({
                    options: defaultExtensionOptions,
                    sectionNumbering: numbering,
                  })
                )
                const onCoursePage = [...course.resources, ...course.activities].find(
                  (item) => parsePageLink(item.href) === activityLink
                )
                expect(onCoursePage).toBeDefined()

                // The activity page has to load the course page: nothing is stored yet
                const storage = createMemoryPageStorage({
                  options: defaultExtensionOptions,
                  sectionNumbering: numbering,
                  documents: { [courseLink]: coursePage() },
                })
                const activity = new ActivityPage(activityLink, parse(html), {
                  ...defaultExtensionOptions,
                })
                await activity.scan(storage)

                expect(activity.resources.length).toBeGreaterThan(0)
                for (const resource of activity.resources) {
                  expect(resource.section).toBe(onCoursePage?.section)
                  expect(resource.sectionIndex).toBe(onCoursePage?.sectionIndex)
                  if (numbering === "moodle") {
                    expect(resource.sectionIndex).toBe((section?.num ?? NaN) + 1)
                  }
                }
                // Loading the course page for its context does not count as visiting it
                expect(Object.keys(storage.courseData)).toEqual([activityLink])
              }
            })

            check(page, "embedded files", async () => {
              const scanned = await model()
              const byName = (a: { name: string }, b: { name: string }) =>
                a.name.localeCompare(b.name)

              expect(scanned.resources.every((r) => r.type === "pluginfile")).toBe(true)
              expect(
                scanned.resources
                  .map((r) => ({ name: r.name, href: withoutQuery(r.href) }))
                  .sort(byName)
              ).toEqual(expectedFiles.map((e) => ({ name: e.name, href: e.href })).sort(byName))
            })

            check(page, "activities", async () => {
              // Activities are only tracked on course pages.
              expect((await model()).activities).toEqual([])
            })
          })
        }
      })
    }
  })
}

describe("Moodle version matrix", () => {
  it("has captured fixtures", () => {
    expect(capturedVersions().length).toBeGreaterThan(0)
  })
})

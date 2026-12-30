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
import FolderPage from "@/models/FolderPage"
import CoursePage from "@/models/CoursePage"
import MoodlePage from "@/models/MoodlePage"
import SectionPage from "@/models/SectionPage"
import { createMemoryPageStorage } from "@/tracking/tests/memoryPageStorage"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import { replaceFilesWithFolderArchives } from "@shared/folderArchive"
import {
  getDownloadButton,
  getDownloadIdTag,
  getQuerySelector,
  parseCourseLink,
  parsePageLink,
} from "@shared/parser"
import { SECTION_NUMBERING, SectionNumbering } from "@shared/sectionNumbering"
import { ExtensionOptions, FolderResource } from "types"

import { Check, findKnownIssue } from "./knownIssues"
import {
  ExpectedContent,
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

const FOLDER_PAGE = "activity-folder"

function compareByName(first: { name: string }, second: { name: string }): number {
  return first.name.localeCompare(second.name)
}

/** "/Solutions/Week 1/" in the seed is the subfolder "Week 1" inside the subfolder "Solutions". */
function getSeededSubfolders(path = "/"): string[] {
  return path.split("/").filter((subfolder) => subfolder !== "")
}

/** Moodle links some files with a download flag; the file is the same with and without it. */
/** Tells whether the course page links the folder instead of showing its files. */
function isLinkedFolder(folder: { isInline: boolean }): boolean {
  return !folder.isInline
}

function withoutQuery(href: string): string {
  return href.replace(/\?forcedownload=1$/, "")
}

function memoize<T>(create: () => T): () => T {
  let result: T | undefined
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
    it("detects the course links of the course overview web service", () => {
      const courses = loadEnrolledCourses(version.id)

      expect(courses.length).toBeGreaterThan(0)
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
                expect(document.querySelector("[data-region='myoverview']")).not.toBeNull()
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
            const parsedPage = memoize(() => parse(html))
            // Before Moodle 4.0 the general section stays on top of every single-section page.
            const showsGeneral = testCase.isSection && html.includes('id="section-0"')
            const sections = showsGeneral ? ["general", ...testCase.sections] : testCase.sections
            const expected = expectedContent(
              manifest,
              course,
              sections,
              testCase.summaries ?? sections
            )
            const model = memoize(() =>
              scan(createCourseModel(urlOf(page), parse(html), { ...defaultExtensionOptions }), {
                ...defaultExtensionOptions,
              })
            )

            check(page, "page type", async () => {
              expect(parsedPage().querySelector("#region-main")).not.toBeNull()
              expect((await model()).pageType).toBe("course")
              expect(getSupportedPage(urlOf(page))).toBe("course")
              expect(getPageFromBodyId(parsedPage().body.id)).toBe("course")
            })

            check(page, "course name", async () => {
              expect((await model()).name).toBe(seedCourse(course).fullname)
            })

            check(page, "course shortcut", async () => {
              // Not every theme prints the short name. Where it is missing there is nothing
              // to find. A course page can print it anywhere, a page that shows a single
              // section only in the breadcrumb.
              const printedIn = testCase.isSection
                ? parsedPage().querySelector("#page-navbar")
                : parsedPage().body
              const printed = printedIn?.textContent?.includes(seedCourse(course).shortname)
              expect((await model()).shortcut).toBe(
                printed ? seedCourse(course).shortname : "Unknown Shortcut"
              )
            })

            checkContent(page, expected, model)

            check(page, "images", async () => {
              // Images in text are only offered when the user turned the option on.
              const pluginFileHrefs = (scannedPage: MoodlePage) =>
                scannedPage.resources
                  .filter((resource) => resource.type === "pluginfile")
                  .map((resource) => withoutQuery(resource.href))
              const imageOptions = { ...defaultExtensionOptions, includeImage: true }
              const pageWithImages = await scan(
                createCourseModel(urlOf(page), parse(html), imageOptions),
                imageOptions
              )
              const hrefsWithoutImages = pluginFileHrefs(await model())
              const hrefsWithImages = pluginFileHrefs(pageWithImages)

              for (const image of expected.images) {
                expect(hrefsWithoutImages).not.toContain(image.href)
                expect(hrefsWithImages).toContain(image.href)
              }
              expect(hrefsWithImages.length - hrefsWithoutImages.length).toBe(
                expected.images.length
              )
            })

            check(page, "sections", async () => {
              const scanned = await model()
              const all = [...scanned.resources, ...scanned.activities]
              const seeded = [
                ...expected.files,
                ...expected.folders.filter(isLinkedFolder),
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
                SECTION_NUMBERING.COURSE
              )
              const countedItems = [...counted.resources, ...counted.activities]
              const numbers = new Map<number, Set<number>>()
              const keysMissingInCountedScan: string[] = []
              for (const e of seeded) {
                const item = countedItems.find(
                  (r) => withoutQuery(r.href) === e.href && r.name === e.name
                )
                if (!item) {
                  keysMissingInCountedScan.push(e.key)
                  continue
                }
                numbers.set(
                  e.sectionNum,
                  (numbers.get(e.sectionNum) ?? new Set()).add(item.sectionIndex)
                )
              }
              expect(keysMissingInCountedScan).toEqual([])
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
              expected.folders
                .filter(isLinkedFolder)
                .map((e) => ({ name: e.name, href: e.href, isInline: e.isInline }))
            )
          })

          check(page, "inline folders as ZIP files", async () => {
            const { resources } = await model()
            const inlineFolders = expected.folders.filter((folder) => !isLinkedFolder(folder))

            // The files of a folder that is shown on the course page are listed one by one
            expect(
              resources.filter((r) => r.type === "folder" && (r as FolderResource).isInline)
            ).toEqual([])
            expect(
              replaceFilesWithFolderArchives(resources, resources)
                .filter((r) => r.type === "folder" && (r as FolderResource).isInline)
                .map((r) => ({ name: r.name, href: r.href }))
            ).toEqual(inlineFolders.map((e) => ({ name: e.name, href: e.href })))
          })

          check(page, "url resources", async () => {
            const found = (await model()).resources.filter((r) => r.type === "url")
            expect(found.map((r) => ({ name: r.name, href: r.href }))).toEqual(
              expected.urls.map((e) => ({ name: e.name, href: e.href }))
            )
          })

          check(page, "embedded files", async () => {
            const found = (await model()).resources.filter((r) => r.type === "pluginfile")
            expect(
              found.map((r) => ({ name: r.name, href: withoutQuery(r.href) })).sort(compareByName)
            ).toEqual(
              expected.embedded.map((e) => ({ name: e.name, href: e.href })).sort(compareByName)
            )
          })

          async function checkFileTypes(typedFiles: ExpectedContent["files"]) {
            const { resources } = await model()
            const fileTypes = new Map(
              resources.map((resource) => [withoutQuery(resource.href), resource.fileType])
            )
            expect(
              typedFiles.map((e) => ({ name: e.name, fileType: fileTypes.get(e.href) }))
            ).toEqual(typedFiles.map((e) => ({ name: e.name, fileType: e.fileType })))
          }

          check(page, "file types", () => checkFileTypes(expected.files))
          check(page, "linked file types", () =>
            checkFileTypes([...expected.urls, ...expected.embedded])
          )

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
            const model = memoize(() =>
              scan(createCourseModel(urlOf(page), parse(html), { ...defaultExtensionOptions }), {
                ...defaultExtensionOptions,
              })
            )

            check(page, "page type", async () => {
              expect((await model()).pageType).toBe("course")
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

        // What the downloader reads from a folder page that it fetches for a download from the
        // course page: the archive button or the file links (see downloader.ts). The scan of
        // an opened folder page is checked with the activity pages below.
        if (captured(FOLDER_PAGE)) {
          describe(`${FOLDER_PAGE} (fetched for a download)`, () => {
            const page = FOLDER_PAGE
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
            files: ["introAttachments", "submission"],
            pageType: "activity",
            Model: ActivityPage,
          },
          {
            page: "activity-page",
            module: "page",
            files: ["files"],
            pageType: "activity",
            Model: ActivityPage,
          },
          {
            page: FOLDER_PAGE,
            module: "folder-page",
            files: ["files"],
            pageType: "folder",
            Model: FolderPage,
          },
        ] as const

        for (const { page, module, files, pageType, Model } of activityCases) {
          if (!captured(page)) continue

          describe(page, () => {
            const html = loadPage(version.id, theme, page)
            const expectedFiles = expectedModuleFiles(manifest, "topics", module, [...files])
            // A folder page lists its files only when the folder is not downloaded as a ZIP file
            const fileByFileOptions = { ...defaultExtensionOptions, downloadFolderAsZip: false }
            const model = memoize(() =>
              scan(new Model(parsePageLink(urlOf(page)), parse(html), { ...fileByFileOptions }), {
                ...fileByFileOptions,
              })
            )

            check(page, "page type", async () => {
              expect((await model()).pageType).toBe(pageType)
              const document = parse(html)
              const seeded = seededModule(manifest, "topics", module)
              expect(document.querySelector("#region-main")).not.toBeNull()
              expect(getSupportedPage(urlOf(page))).toBe(pageType)
              expect(getPageFromBodyId(document.body.id)).toBe(pageType)
              expect(urlOf(page)).toBe(
                `${SITE_ORIGIN}/mod/${seeded.def.type}/view.php?id=${seeded.module.cmid}`
              )
            })

            check(page, "course name", async () => {
              expect((await model()).name).toBe(seedCourse("topics").fullname)
            })

            check(page, "course shortcut", async () => {
              expect((await model()).shortcut).toBe(seedCourse("topics").shortname)
            })

            check(page, "sections", async () => {
              const courseLink = urlOf("course-topics")
              const coursePage = () => parse(loadPage(version.id, theme, "course-topics"))
              const { sectionKey } = seededModule(manifest, "topics", module).module
              const section = manifest.courses.topics.sections.find((s) => s.key === sectionKey)
              const activityLink = parsePageLink(urlOf(page))

              for (const numbering of [SECTION_NUMBERING.MOODLE, SECTION_NUMBERING.COURSE]) {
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

                const storage = createMemoryPageStorage({
                  options: defaultExtensionOptions,
                  sectionNumbering: numbering,
                  documents: { [courseLink]: coursePage() },
                })
                const activity = new Model(activityLink, parse(html), {
                  ...defaultExtensionOptions,
                })
                await activity.scan(storage)

                expect(activity.resources.length).toBeGreaterThan(0)
                for (const resource of activity.resources) {
                  expect(resource.section).toBe(onCoursePage?.section)
                  expect(resource.sectionIndex).toBe(onCoursePage?.sectionIndex)
                  if (numbering === SECTION_NUMBERING.MOODLE) {
                    expect(resource.sectionIndex).toBe((section?.num ?? NaN) + 1)
                  }
                }
                expect(Object.keys(storage.courseData)).toEqual([activityLink])
              }
            })

            check(page, "embedded files", async () => {
              const scanned = await model()

              expect(scanned.resources.every((r) => r.type === "pluginfile")).toBe(true)
              expect(
                scanned.resources
                  .map((r) => ({ name: r.name, href: withoutQuery(r.href) }))
                  .sort(compareByName)
              ).toEqual(
                expectedFiles.map((e) => ({ name: e.name, href: e.href })).sort(compareByName)
              )
            })

            check(page, "activities", async () => {
              // Activities are only tracked on course pages.
              expect((await model()).activities).toEqual([])
            })

            if (page === FOLDER_PAGE) {
              check(page, "folder contents", async () => {
                const { def } = seededModule(manifest, "topics", module)
                const seededFiles = (def.files ?? []).map((file) => ({
                  name: file.name,
                  partOfFolder: def.name,
                  subfolders: getSeededSubfolders(file.path),
                }))
                const found = (await model()).resources.map((resource) => ({
                  name: resource.name,
                  partOfFolder: resource.partOfFolder,
                  subfolders: resource.subfolders ?? [],
                }))

                expect(found.sort(compareByName)).toEqual(seededFiles.sort(compareByName))
              })

              check(page, "folder as ZIP file", async () => {
                const { def, module: seeded } = seededModule(manifest, "topics", module)
                const zipOptions = { ...defaultExtensionOptions, downloadFolderAsZip: true }
                const folder = await scan(
                  new Model(parsePageLink(urlOf(page)), parse(html), { ...zipOptions }),
                  { ...zipOptions }
                )

                const folderArchiveURL = `${SITE_ORIGIN}/mod/folder/download_folder.php?id=${seeded.cmid}`

                expect(folder.resources.length).toBeGreaterThan(0)
                expect(folder.resources.map((resource) => resource.folderArchiveURL)).toEqual(
                  folder.resources.map(() => folderArchiveURL)
                )
                expect(
                  replaceFilesWithFolderArchives(folder.resources, folder.resources).map(
                    (resource) => ({
                      name: resource.name,
                      href: resource.href,
                      type: resource.type,
                    })
                  )
                ).toEqual([{ name: def.name, href: folderArchiveURL, type: "folder" }])
              })
            }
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

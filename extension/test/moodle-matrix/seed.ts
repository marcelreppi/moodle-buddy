/**
 * What was seeded into every Moodle of the version matrix, and what a student must therefore
 * find on each captured page.
 *
 * Expectations are built from two sources only: the seed definition
 * (scripts/moodle-matrix/seed/content.json) and the manifest the seeder wrote for a version
 * (ids, section names and file URLs as reported by Moodle itself). Nothing here is derived
 * from what the parser returns.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import type { FileType } from "@shared/fileTypes"

export const SITE_ORIGIN = "https://moodle.example.edu"

// __dirname and not import.meta.url: the browser tests load this file as CommonJS
const matrixDir = path.resolve(__dirname, "../../scripts/moodle-matrix")
export const fixturesDir = path.join(__dirname, "fixtures")

// --- Seed definition -----------------------------------------------------------------

type Access = "hidden" | "restricted-shown" | "restricted-hidden" | "restriction-met"

interface SeedFile {
  key: string
  name: string
  path?: string
  /** How a file is referenced from text: as a link, an image or a media player. */
  linked?: "link" | "image" | "video" | "audio"
}

interface SeedModule {
  key: string
  type: string
  name?: string
  access?: Access
  requires?: string
  file?: string
  externalurl?: string
  display?: string
  files?: SeedFile[]
  introAttachments?: SeedFile[]
  submission?: SeedFile[]
  modules?: SeedModule[]
}

interface SeedSection {
  key: string
  name: string | null
  visible?: boolean
  summaryFiles?: SeedFile[]
  modules: SeedModule[]
}

export interface SeedCourse {
  key: "topics" | "weeks" | "paged"
  fullname: string
  shortname: string
  format: string
  layout: "single" | "paged"
}

interface SeedContent {
  courses: SeedCourse[]
  sections: SeedSection[]
}

export const content: SeedContent = JSON.parse(
  readFileSync(path.join(matrixDir, "seed/content.json"), "utf8")
)

// --- Manifest written by the seeder for one version ----------------------------------

interface ManifestSection {
  key: string
  num: number
  id: number
  name: string
  parentKey?: string
}

interface ManifestModule {
  type: string
  cmid: number
  contextId: number
  instanceId: number
  sectionKey: string
}

interface ManifestCourse {
  id: number
  contextId: number
  sections: ManifestSection[]
  modules: Record<string, ManifestModule>
  files: Record<string, { name: string; url: string }>
}

export interface CapturedPage {
  requested: string
  path: string
  status: number
}

export interface Manifest {
  version: string
  branch: string
  features: Record<string, boolean>
  courses: Record<SeedCourse["key"], ManifestCourse>
  pages: Record<string, Record<string, CapturedPage>>
}

export interface MatrixVersion {
  id: string
  branch: string
  lts?: boolean
  development?: boolean
}

const { versions }: { versions: MatrixVersion[] } = JSON.parse(
  readFileSync(path.join(matrixDir, "versions.json"), "utf8")
)

/** Versions that have committed fixtures, oldest first. */
export function capturedVersions(): MatrixVersion[] {
  if (!existsSync(fixturesDir)) return []
  // A directory without manifest is a capture that is still running or was aborted.
  const captured = readdirSync(fixturesDir).filter((id) =>
    existsSync(path.join(fixturesDir, id, "manifest.json"))
  )
  const known = versions.filter((v) => captured.includes(v.id))
  // A version that was captured before it was added to versions.json still gets tested.
  const unknown = captured
    .filter((id) => !versions.some((v) => v.id === id))
    .map((id) => ({ id, branch: id }))
  return [...known, ...unknown]
}

export function loadManifest(version: string): Manifest {
  return JSON.parse(readFileSync(path.join(fixturesDir, version, "manifest.json"), "utf8"))
}

export function loadPage(version: string, theme: string, page: string): string {
  return readFileSync(path.join(fixturesDir, version, theme, `${page}.html`), "utf8")
}

export function loadEnrolledCourses(version: string): Array<Record<string, unknown>> {
  return JSON.parse(readFileSync(path.join(fixturesDir, version, "enrolled-courses.json"), "utf8"))
}

// --- Expected page content -------------------------------------------------------------

export interface ExpectedItem {
  /** Key of the seeded module or file, for readable failure messages. */
  key: string
  name: string
  href: string
  /** Name of the section the item sits in, as Moodle reports it. */
  section: string
  /** Number of that section in the course. */
  sectionNum: number
  /** Type of the seeded file. Set for everything that is a file. */
  fileType?: FileType
}

/**
 * What every seeded file is, written down by hand so that the expectation does not come from
 * the code under test.
 */
const SEEDED_FILE_TYPE_BY_EXTENSION: Record<string, FileType> = {
  pdf: "PDF",
  docx: "DOCUMENT",
  csv: "SPREADSHEET",
  zip: "ARCHIVE",
  png: "IMAGE",
  mp4: "VIDEO",
  mp3: "AUDIO",
  txt: "TEXT",
}

function seededFileType(fileName: string): FileType {
  const extension = fileName.split(".").pop() ?? ""
  const fileType = SEEDED_FILE_TYPE_BY_EXTENSION[extension]
  if (!fileType) throw new Error(`The type of the seeded file ${fileName} is not written down`)
  return fileType
}

export interface ExpectedFolder extends ExpectedItem {
  isInline: boolean
}

export interface ExpectedActivity extends ExpectedItem {
  activityType: string
}

export interface ExpectedContent {
  files: ExpectedItem[]
  folders: ExpectedFolder[]
  urls: ExpectedItem[]
  /** Files referenced from text: label and section summary links, media players. */
  embedded: ExpectedItem[]
  /** Images referenced from text. Only scanned when the image option is on. */
  images: ExpectedItem[]
  activities: ExpectedActivity[]
  /** Seeded modules a student must not get: hidden, or restricted without a link. */
  inaccessible: Array<{ key: string; name: string; cmid: number }>
}

interface PlacedModule {
  def: SeedModule
  /** Key of the section or subsection that directly contains the module. */
  sectionKey: string
  /** Key of the top-level section. */
  topSectionKey: string
  sectionVisible: boolean
}

function placeModules(manifest: Manifest): PlacedModule[] {
  const placed: PlacedModule[] = []
  for (const section of content.sections) {
    const sectionVisible = section.visible !== false
    for (const def of section.modules) {
      if (def.requires && !manifest.features[def.requires]) continue
      placed.push({ def, sectionKey: section.key, topSectionKey: section.key, sectionVisible })
      for (const child of def.modules ?? []) {
        placed.push({
          def: child,
          sectionKey: def.key,
          topSectionKey: section.key,
          sectionVisible,
        })
      }
    }
  }
  return placed
}

/**
 * A URL resource only counts as a file when it points to one. Moodle shows a file type icon for
 * it then, which is what the parser goes by. A link to a website is listed as an activity.
 */
function pointsToFile(url: string): boolean {
  return /\.[a-z0-9]{2,5}$/i.test(new URL(url).pathname)
}

/**
 * Everything a student finds in the given sections of a course.
 *
 * @param sectionKeys sections whose activities are on the page (subsections included by
 *   listing them)
 * @param summaryKeys sections whose summary text is on the page
 */
export function expectedContent(
  manifest: Manifest,
  courseKey: SeedCourse["key"],
  sectionKeys: string[],
  summaryKeys: string[] = sectionKeys
): ExpectedContent {
  const course = manifest.courses[courseKey]
  const sectionOf = (key: string) => {
    const section = course.sections.find((s) => s.key === key)
    if (!section) throw new Error(`Section ${key} is missing from the manifest`)
    return section
  }
  const fileOf = (key: string) => {
    const file = course.files[key]
    if (!file) throw new Error(`File ${key} is missing from the manifest`)
    return file
  }

  const expected: ExpectedContent = {
    files: [],
    folders: [],
    urls: [],
    embedded: [],
    images: [],
    activities: [],
    inaccessible: [],
  }

  const addTextFiles = (files: SeedFile[] | undefined, sectionKey: string) => {
    const section = sectionOf(sectionKey)
    for (const file of files ?? []) {
      const item = {
        key: file.key,
        name: file.name,
        href: fileOf(file.key).url,
        section: section.name,
        sectionNum: section.num,
        fileType: seededFileType(file.name),
      }
      if (file.linked === "image") expected.images.push(item)
      else expected.embedded.push(item)
    }
  }

  for (const section of content.sections) {
    if (section.visible === false || !summaryKeys.includes(section.key)) continue
    addTextFiles(section.summaryFiles, section.key)
  }

  for (const { def, sectionKey, sectionVisible } of placeModules(manifest)) {
    if (!sectionKeys.includes(sectionKey)) continue

    const module = course.modules[def.key]
    if (!module) throw new Error(`Module ${def.key} is missing from the manifest`)
    const section = sectionOf(sectionKey)

    const visible = sectionVisible && def.access !== "hidden" && def.access !== "restricted-hidden"
    const linked = visible && def.access !== "restricted-shown"
    if (!linked) {
      expected.inaccessible.push({ key: def.key, name: def.name ?? def.key, cmid: module.cmid })
      continue
    }

    const item = {
      key: def.key,
      name: def.name ?? "",
      href: `${SITE_ORIGIN}/mod/${def.type}/view.php?id=${module.cmid}`,
      section: section.name,
      sectionNum: section.num,
    }

    switch (def.type) {
      case "resource":
        expected.files.push({ ...item, fileType: seededFileType(def.file ?? "") })
        break
      case "folder":
        if (def.display === "inline") {
          // An inline folder has no page of its own; its files are listed on the course page.
          addTextFiles(def.files, sectionKey)
          expected.folders.push({
            ...item,
            href: `${SITE_ORIGIN}/mod/folder/download_folder.php?id=${module.cmid}`,
            isInline: true,
          })
        } else {
          expected.folders.push({ ...item, isInline: false })
        }
        break
      case "url":
        if (pointsToFile(def.externalurl ?? "")) {
          expected.urls.push({ ...item, fileType: seededFileType(def.externalurl ?? "") })
        } else {
          expected.activities.push({ ...item, activityType: "url" })
        }
        break
      case "label":
        addTextFiles(def.files, sectionKey)
        break
      case "subsection":
        // Structure, not content: neither a resource nor an activity.
        break
      default:
        expected.activities.push({ ...item, activityType: def.type })
    }
  }

  return expected
}

/** Keys of the sections a student sees, optionally with the subsections nested in them. */
export function visibleSectionKeys(manifest: Manifest, courseKey: SeedCourse["key"]): string[] {
  const hidden = content.sections.filter((s) => s.visible === false).map((s) => s.key)
  return manifest.courses[courseKey].sections
    .filter((s) => !hidden.includes(s.key) && !hidden.includes(s.parentKey ?? ""))
    .map((s) => s.key)
}

/** A section together with the subsections that are shown inside it. */
export function sectionWithSubsections(
  manifest: Manifest,
  courseKey: SeedCourse["key"],
  sectionKey: string
): string[] {
  const nested = manifest.courses[courseKey].sections
    .filter((s) => s.parentKey === sectionKey)
    .map((s) => s.key)
  return [sectionKey, ...nested]
}

/** Files of one seeded module as Moodle links them, in seed order. */
export function expectedModuleFiles(
  manifest: Manifest,
  courseKey: SeedCourse["key"],
  moduleKey: string,
  kinds: Array<"files" | "introAttachments" | "submission">
): Array<{ key: string; name: string; href: string }> {
  const course = manifest.courses[courseKey]
  const def = placeModules(manifest).find((m) => m.def.key === moduleKey)?.def
  if (!def) throw new Error(`Module ${moduleKey} is not part of the seed`)

  return kinds
    .flatMap((kind) => def[kind] ?? [])
    .filter((file) => file.linked !== "image")
    .map((file) => ({ key: file.key, name: file.name, href: course.files[file.key].url }))
}

export function seededModule(manifest: Manifest, courseKey: SeedCourse["key"], moduleKey: string) {
  const def = placeModules(manifest).find((m) => m.def.key === moduleKey)?.def
  const module = manifest.courses[courseKey].modules[moduleKey]
  if (!def || !module) throw new Error(`Module ${moduleKey} is not part of the seed`)
  return { def, module }
}

export function seedCourse(key: SeedCourse["key"]): SeedCourse {
  const course = content.courses.find((c) => c.key === key)
  if (!course) throw new Error(`Course ${key} is not part of the seed`)
  return course
}

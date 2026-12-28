/**
 * What was put into the Moodle of these tests, turned into what must end up on disk.
 *
 * Everything here comes from the seed definition (scripts/moodle-matrix/seed/content.json),
 * from the ids and file addresses that Moodle reported while it was seeded, and from the bytes
 * the seeder uploaded. Nothing is derived from what the extension finds.
 */
import path from "node:path"

import {
  SITE_ORIGIN,
  content,
  expectedContent,
  seededModule,
  visibleSectionKeys,
  type ExpectedContent,
  type ExpectedItem,
  type SeedCourse,
} from "../../../test/moodle-matrix/seed"
import type { RealMoodle } from "./realMoodle"

type CourseKey = SeedCourse["key"]

/**
 * The bytes the seeder uploaded for a file of this name.
 * Mirrors matrix_file_content() in scripts/moodle-matrix/seed/seed.php.
 */
export function seededBytes(fileName: string): Buffer {
  switch (path.extname(fileName).toLowerCase()) {
    case ".pdf":
      return Buffer.from(
        "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n" +
          "2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"
      )
    case ".png":
      return Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
        "base64"
      )
    case ".zip":
    case ".docx":
      return Buffer.concat([Buffer.from("PK\x05\x06", "latin1"), Buffer.alloc(18)])
    default:
      return Buffer.from(`Moodle Buddy matrix file: ${fileName}\n`)
  }
}

/**
 * Seeded names that cannot be used as they are: Windows allows neither `:` nor `"` in a file
 * name, and browsers refuse `%`.
 */
const NAMES_ON_DISK: Record<string, string> = {
  "Matrix Topics: Grundlagen & Übungen": "Matrix Topics Grundlagen & Übungen",
  'Übung 1: Lösungen & "Notizen" (final)': "Übung 1 Lösungen & Notizen (final)",
  "Übungsblatt 1 (Lösung) #2 [final]+50%.pdf": "Übungsblatt 1 (Lösung) #2 [final]+50_.pdf",
}

export function onDisk(name: string): string {
  return NAMES_ON_DISK[name] ?? name
}

/** The folder a course is saved to. */
export function courseFolder(courseKey: CourseKey): string {
  const course = content.courses.find((c) => c.key === courseKey)
  if (!course) throw new Error(`Course ${courseKey} is not part of the seed`)
  return onDisk(course.fullname)
}

export interface SeededFolderFile {
  name: string
  /** Path inside the folder, e.g. "/" or "/Solutions/" */
  path: string
}

export interface SeededPage extends ExpectedContent {
  /** Name of the file that was uploaded for a file activity, by the key of the activity */
  uploadOf: (key: string) => string
  /** Files of a folder activity, by the key of the activity */
  filesOf: (key: string) => SeededFolderFile[]
}

/** The path and the content a file activity is saved with under the default options. */
export function savedFile(
  seeded: SeededPage,
  courseKey: CourseKey,
  file: ExpectedItem
): [path: string, content: Buffer] {
  const upload = seeded.uploadOf(file.key)
  const fileName = `${onDisk(file.name)}${path.extname(upload)}`
  return [`${courseFolder(courseKey)}/${fileName}`, seededBytes(upload)]
}

/**
 * What a student finds in the given sections of a course (all visible sections by default),
 * with the addresses of this site.
 */
export function seededPage(
  moodle: RealMoodle,
  courseKey: CourseKey,
  sectionKeys = visibleSectionKeys(moodle.manifest, courseKey)
): SeededPage {
  const expected = expectedContent(moodle.manifest, courseKey, sectionKeys)
  const atThisSite = <T extends { href: string }>(items: T[]): T[] =>
    items.map((item) => ({ ...item, href: item.href.replace(SITE_ORIGIN, moodle.origin) }))

  const def = (key: string) => seededModule(moodle.manifest, courseKey, key).def
  return {
    files: atThisSite(expected.files),
    folders: atThisSite(expected.folders),
    urls: atThisSite(expected.urls),
    embedded: expected.embedded,
    images: expected.images,
    activities: atThisSite(expected.activities),
    inaccessible: expected.inaccessible,
    uploadOf: (key) => {
      const { file } = def(key)
      if (!file) throw new Error(`${key} is not a file activity`)
      return file
    },
    filesOf: (key) => (def(key).files ?? []).map((f) => ({ name: f.name, path: f.path ?? "/" })),
  }
}

/** Files of the folders that are shown on the course page itself. */
export function filesOfInlineFolders(seeded: SeededPage): SeededFolderFile[] {
  return seeded.folders
    .filter((folder) => folder.isInline)
    .flatMap((folder) => seeded.filesOf(folder.key))
}

/** Files that texts of the course page link to, without the files of the folders shown on it. */
export function filesLinkedOutsideFolders(seeded: SeededPage): SeededPage["embedded"] {
  const namesOfFolderFiles = new Set(filesOfInlineFolders(seeded).map((file) => file.name))
  return seeded.embedded.filter((file) => !namesOfFolderFiles.has(file.name))
}

import { ExtensionOptions, Resource } from "@types"
import { isFolder } from "@shared/resourceHelpers"
import type { FileNameOptions } from "./useResourcePage"

const PART_SEPARATOR = "_"
const SECTION_INDEX_DIGITS = 2
const FILE_INDEX_DIGITS = 3
const MOODLE_FOLDER = "Moodle"
const FOLDER_STRUCTURE_WITH_SECTIONS = "CourseSectionFile"
const FOLDER_STRUCTURE_COURSE_ONLY = "CourseFile"
const ZIP_EXTENSION = ".zip"

export interface PathContext {
  courseName: string
  courseShortcut: string
  fileNameOptions: FileNameOptions
  folderOptions: Pick<
    ExtensionOptions,
    "folderStructure" | "saveToMoodleFolder" | "downloadFolderAsZip"
  >
}

export interface PathPreview {
  folders: string[]
  fileName: string
}

function padIndex(index: number, digits: number): string {
  return String(index).padStart(digits, "0")
}

function getFileNameParts(resource: Resource, context: PathContext): string[] {
  const { courseName, courseShortcut, fileNameOptions } = context
  const parts: string[] = []
  if (fileNameOptions.prependCourseShortcutToFileName) parts.push(courseShortcut)
  if (fileNameOptions.prependCourseNameToFileName) parts.push(courseName)
  if (fileNameOptions.prependSectionIndexToFileName) {
    parts.push(padIndex(resource.sectionIndex, SECTION_INDEX_DIGITS))
  }
  if (fileNameOptions.prependSectionToFileName) parts.push(resource.section)
  if (fileNameOptions.prependFileIndexToFileName) {
    parts.push(padIndex(resource.resourceIndex, FILE_INDEX_DIGITS))
  }
  parts.push(resource.name)
  return parts.filter((part) => part !== "")
}

function getSectionFolder(resource: Resource, context: PathContext): string {
  if (context.fileNameOptions.prependSectionIndexToFolderName) {
    const sectionIndex = padIndex(resource.sectionIndex, SECTION_INDEX_DIGITS)
    return `${sectionIndex}${PART_SEPARATOR}${resource.section}`
  }
  return resource.section
}

export function getFolders(resource: Resource, context: PathContext): string[] {
  const { courseName, folderOptions } = context
  const folders: string[] = []
  if (folderOptions.saveToMoodleFolder) folders.push(MOODLE_FOLDER)

  const hasCourseFolder =
    courseName !== "" &&
    [FOLDER_STRUCTURE_COURSE_ONLY, FOLDER_STRUCTURE_WITH_SECTIONS].includes(
      folderOptions.folderStructure
    )
  if (!hasCourseFolder) return folders

  folders.push(courseName)
  const hasSectionFolder =
    folderOptions.folderStructure === FOLDER_STRUCTURE_WITH_SECTIONS && resource.section !== ""
  if (hasSectionFolder) folders.push(getSectionFolder(resource, context))
  return folders
}

/**
 * Where a file will roughly be saved, to show it before the download. The real name is made by
 * the downloader, which also knows the file type and replaces characters the disk rejects.
 */
export function getPathPreview(resource: Resource, context: PathContext): PathPreview {
  const name = getFileNameParts(resource, context).join(PART_SEPARATOR)
  const isZippedFolder = isFolder(resource) && context.folderOptions.downloadFolderAsZip
  return {
    folders: getFolders(resource, context),
    fileName: isZippedFolder ? `${name}${ZIP_EXTENSION}` : name,
  }
}

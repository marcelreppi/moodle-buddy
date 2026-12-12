import { CourseContext, CourseData } from "./course.types"

export type FolderStructure = "CourseFile" | "CourseSectionFile"

export interface ExtensionOptions {
  onlyNewResources: boolean
  useMoodleFileName: boolean
  showDownloadOptions: boolean
  prependCourseShortcutToFileName: boolean
  prependCourseNameToFileName: boolean
  prependSectionToFileName: boolean
  prependSectionIndexToFileName: boolean
  prependSectionIndexToFolderName: boolean
  prependFileIndexToFileName: boolean
  prependLastModifiedToFileName: boolean
  alwaysShowDetails: boolean
  disableInteractionTracking: boolean
  defaultMoodleURL: string
  autoSetMoodleURL: boolean
  /**
   * Background scanning interval in minutes
   */
  backgroundScanInterval: number
  enableBackgroundScanning: boolean
  downloadFolderAsZip: boolean
  saveToMoodleFolder: boolean
  folderStructure: FolderStructure
  includeVideo: boolean
  includeAudio: boolean
  includeImage: boolean
  maxConcurrentDownloads: number
  maxCoursesOnDashboardPage: number
  detectFileUpdates: boolean
  customSelectorCourseName: string
  customSelectorCourseShortcut: string
  customSelectorSectionElement: string
  customSelectorSectionName: string
}

/**
 * How sections are numbered in the names of downloads:
 * - "moodle": the number Moodle gives the section plus one, so that the general section,
 *   which Moodle numbers 0, is section 1
 * - "course": the position among the sections of the course page that have content,
 *   starting at 1. This is the numbering of version 1.59 and before.
 */
export type SectionNumbering = "course" | "moodle"

export type StoredCourseData = Record<string, CourseData>

/** By the link of the course page. */
export type StoredCourseContext = Record<string, CourseContext>

export interface ExtensionStorage {
  options: ExtensionOptions
  browserId: string
  overviewCourseLinks: string[]
  nUpdates: number
  userHasRated: boolean
  totalDownloadedFiles: number
  rateHintLevel: number
  courseData: StoredCourseData
  /** Missing in storages written by version 1.59 and before. */
  courseContext?: StoredCourseContext
  /** Missing in storages written by version 1.59 and before, see `resolveSectionNumbering`. */
  sectionNumbering?: SectionNumbering
  /**
   * Timestamp of last background scan in milliseconds
   */
  lastBackgroundScanMillis: number
}

export type SupportedPage = "course" | "activity" | "dashboard" | "videoservice"

export interface SelectionTab {
  id: string
  title: string
}

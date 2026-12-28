import type { UsageDataChoice } from "@shared/firefoxDataConsent"
import type { SectionNumbering } from "@shared/sectionNumbering"
import { CourseContext, CourseData } from "./course.types"

export type FolderStructure = "CourseFile" | "CourseSectionFile" | "None"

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
  warnAboutMissingLogin: boolean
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

export type StoredCourseData = Record<string, CourseData>

export type CourseContextByCourseLink = Record<string, CourseContext>

export type UpdateCountByCourseLink = Record<string, number>

export interface ExtensionStorage {
  options: ExtensionOptions
  browserId: string
  overviewCourseLinks: string[]
  nUpdates: number
  nUpdatesByCourseLink?: UpdateCountByCourseLink
  userHasRated: boolean
  totalDownloadedFiles: number
  rateHintLevel: number
  courseData: StoredCourseData
  // Missing in a storage written by version 1.59 or before
  sectionNumbering?: SectionNumbering
  /**
   * Timestamp of last background scan in milliseconds
   */
  lastBackgroundScanMillis: number
  // Missing until the first background scan of a version that knows the login warning
  backgroundScanNeedsLogin?: boolean
  // Only in Firefox, missing until the user makes a choice in Moodle Buddy
  firefoxUsageDataChoice?: UsageDataChoice
  // How many page structures were sent, missing until the first one
  pageSampleCounts?: Record<string, number>
}

export type SupportedPage = "course" | "activity" | "folder" | "dashboard" | "videoservice"

export interface SelectionTab {
  id: string
  title: string
}

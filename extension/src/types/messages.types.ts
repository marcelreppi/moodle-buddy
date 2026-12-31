import type { DownloadFailure } from "@shared/downloadFailure"
import { COMMANDS } from "@shared/constants"
import { PageItems, Resource, VideoServiceResource } from "./course.types"
import { ExtensionOptions, ExtensionStorage, SupportedPage } from "./extension.types"
import {
  FeedbackPayloadData,
  LogPayloadData,
  MoodleDiagnostics,
  PagePayloadData,
} from "./tracker.types"

type Command = (typeof COMMANDS)[keyof typeof COMMANDS]

export interface Message {
  command: Command
}

export interface EventMessage extends Message {
  command: typeof COMMANDS.EVENT
  event: string
  saveURL: boolean
  eventData?: Record<string, any>
}

export interface PageDataMessage extends Message {
  command: typeof COMMANDS.PAGE_DATA
  pageData: PagePayloadData
  // Missing for a page that is sent because of an error
  structureKey?: string
}

export interface FeedbackMessage extends Message {
  command: typeof COMMANDS.FEEDBACK
  feedbackData: FeedbackPayloadData
}

export interface SetBadgeMessage extends Message {
  command: typeof COMMANDS.SET_BADGE
  text: string
  global: boolean
}

export interface LogMessage extends Message {
  command: typeof COMMANDS.LOG
  logData: LogPayloadData
}

export type ScriptName =
  "coursePage" | "activityPage" | "folderPage" | "videoservicePage" | "dashboardPage"

export interface ExecuteScriptMessage extends Message {
  command: typeof COMMANDS.EXECUTE_SCRIPT
  scriptName: ScriptName
}

export interface DashboardDownloadCourseMessage extends Message {
  command: typeof COMMANDS.DASHBOARD_DOWNLOAD_NEW | typeof COMMANDS.DASHBOARD_DOWNLOAD_COURSE
  link: string
}

type CrawlOptions = Pick<
  ExtensionOptions,
  | "useMoodleFileName"
  | "prependCourseNameToFileName"
  | "prependCourseShortcutToFileName"
  | "prependSectionToFileName"
  | "prependSectionIndexToFileName"
  | "prependSectionIndexToFolderName"
  | "prependFileIndexToFileName"
>

export interface CourseCrawlMessage extends Message {
  command: typeof COMMANDS.COURSE_CRAWL
  selectedResources: Resource[]
  options: CrawlOptions
}

export interface ScanInProgressMessage extends Message {
  command: typeof COMMANDS.SCAN_IN_PROGRESS
  completed: number
  total: number
}

export interface ScanResultMessage extends Message {
  command: typeof COMMANDS.SCAN_RESULT
}

export interface PageScanResultMessage extends ScanResultMessage, PageItems {
  courseLink: string
}

export interface DashboardCourseData extends PageItems {
  name: string
  link: string
  isNew: boolean
}

export interface DashboardScanResultMessage extends ScanResultMessage {
  courses: DashboardCourseData[]
}

export interface DashboardUpdateCourseMessage extends Message {
  command: typeof COMMANDS.DASHBOARD_UPDATE_COURSE
  course: DashboardCourseData
  /** The course as it is announced once a download has marked what it saved. */
  isAfterDownload: boolean
}

export interface VideoScanResultMessage extends ScanResultMessage {
  videoResources: VideoServiceResource[]
}

export interface MarkAsSeenMessage extends Message {
  command: typeof COMMANDS.MARK_AS_SEEN
  link: string
}

export interface StateData extends Pick<
  ExtensionStorage,
  | "options"
  | "nUpdates"
  | "backgroundScanNeedsLogin"
  | "userHasRated"
  | "totalDownloadedFiles"
  | "rateHintLevel"
> {
  page: SupportedPage | undefined
}

export interface StateMessage extends Message {
  command: typeof COMMANDS.STATE
  state: StateData
}

// What a download marks as seen on the page it was started from
export interface SeenAfterDownload {
  // What the page lists when the download starts. A ZIP file of a folder stands for the files
  // listed in its place.
  items: PageItems
  // Marked whatever becomes of the files. Other activities can be found while the files are saved.
  seenActivityHrefs: string[]
  // Whether the page compares the dates of its files
  detectFileUpdates: boolean
}

export interface DownloadMessage extends Message {
  command: typeof COMMANDS.DOWNLOAD
  diagnostics?: MoodleDiagnostics
  id: string
  courseLink: string
  courseName: string
  courseShortcut: string
  resources: Resource[]
  options: CrawlOptions
  // Missing for pages that do not remember what was seen, such as the video service
  seenAfterDownload?: SeenAfterDownload
}

export interface DownloadMarkedAsSeenMessage extends Message {
  command: typeof COMMANDS.DOWNLOAD_MARKED_AS_SEEN
  pageLink: string
}

// How a page announces its items after a download has marked some of them as seen
export interface PageUpdateMessage extends Message, PageItems {
  command: typeof COMMANDS.PAGE_UPDATE
  courseLink: string
}

export interface CancelDownloadMessage extends Message {
  command: typeof COMMANDS.CANCEL_DOWNLOAD
  courseLink: string
}

export interface DownloadProgressMessage extends Message {
  command: typeof COMMANDS.DOWNLOAD_PROGRESS
  id: string
  courseName: string
  courseLink: string
  isDone: boolean
  completed: number
  total: number
  errors: number
  isPending?: boolean
  // Moodle answered a request for a file with its login page
  loginRequired?: boolean
  // Only the newly failed item, so progress messages stay small on large courses.
  failure?: DownloadFailure
}

export interface CheckBackgroundScanMessage extends Message {
  command: typeof COMMANDS.CHECK_BACKGROUND_SCAN
  isLoggedInToMoodle: boolean
}

export interface BackgroundCourseScanMessage extends Message {
  command: typeof COMMANDS.BG_COURSE_SCAN
  href: string
  html: string
}

export interface BackgroundCourseScanResultMessage extends Message {
  command: typeof COMMANDS.BG_COURSE_SCAN_RESULT
  nUpdates: number
}

import type { FileType } from "@shared/fileTypes"

export type ResourceTypes = FileResourceTypes | "folder" | "activity"
export type FileResourceTypes = "file" | "pluginfile" | "url" | "videoservice"

export interface Resource {
  href: string
  name: string
  fileType?: FileType
  section: string
  isNew: boolean
  isUpdated: boolean
  isReappeared?: boolean
  type: ResourceTypes
  partOfFolder?: string
  /** The folders inside partOfFolder that lead to the file, outermost first. */
  subfolders?: string[]
  /** The ZIP file of its folder that contains the file, if the folder is to be saved that way. */
  folderArchiveURL?: string
  selected?: boolean // Only used on the frontend
  resourceIndex: number
  sectionIndex: number
  lastModified?: string
  /**
   * Set for a link activity. Moodle shows it with the icon of a file type, and only the icon
   * of a web page says that no file is behind the link.
   */
  linksToFile?: boolean
}

/** A resource that was seen, with the date of the revision that was seen. */
export interface FileResource extends Resource {
  type: FileResourceTypes
}

export interface VideoServiceResource extends Resource {
  type: "videoservice"
  src: string
}

export interface FolderResource extends Resource {
  type: "folder"
  isInline: boolean
}

export interface Activity extends Resource {
  type: "activity"
  activityType: string
}

export interface PageItems<R extends Resource = Resource> {
  resources: R[]
  activities: Activity[]
}

export interface CourseData {
  seenResources: string[]
  seenFileKeys?: Record<string, string>
  reuploadedResources?: string[]
  missingResources?: string[]
  reappearedResources?: string[]
  newResources: string[]
  seenActivities: string[]
  newActivities: string[]
  missingActivities?: string[]
  reappearedActivities?: string[]
  lastModifiedHeaders?: Record<string, string | undefined>
  /**
   * The latest revision that was found on Moodle of files that were not seen in it. A file
   * that is not listed here was seen in the latest revision, or its date is not known.
   */
  unseenRevisions?: Record<string, string>
  /** What the last scan listed. Missing in data that an earlier version stored. */
  listedResources?: string[]
  listedActivities?: string[]
}

export interface SectionOfModule {
  name: string
  moodleNumber?: number
}

// What the course page shows and its section and activity pages do not. A position counts the
// sections with content from 1, and sections with the same name share one.
export interface CourseContext {
  positionBySectionName: Record<string, number>
  positionByMoodleNumber: Record<number, number>
  sectionByModuleKey: Record<string, SectionOfModule>
  updatedAt: number
}

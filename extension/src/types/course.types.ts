export type ResourceTypes = FileResourceTypes | "folder" | "activity"
export type FileResourceTypes = "file" | "pluginfile" | "url" | "videoservice"

export interface Resource {
  href: string
  name: string
  section: string
  isNew: boolean
  isUpdated: boolean
  type: ResourceTypes
  partOfFolder?: string
  selected?: boolean // Only used on the frontend
  resourceIndex: number
  sectionIndex: number
  lastModified?: string
}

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

export interface CourseData {
  seenResources: string[]
  newResources: string[]
  seenActivities: string[]
  newActivities: string[]
  lastModifiedHeaders?: Record<string, string | undefined>
}

/**
 * What the course page knows and its section and activity pages do not: how it numbers its
 * sections and which section each module is in. Stored per course whenever the course page is
 * scanned.
 */
export interface CourseContext {
  /** By section name, as the course page names its sections. */
  sections: Record<
    string,
    {
      /** Position among the sections with content, counted from 1 (numbering "course"). */
      position: number
      /** The number Moodle gives the section, where the course page states it. */
      number?: number
    }
  >
  /** Module key (see `getModuleKey`) to the name of the section the module is listed in. */
  modules: Record<string, string>
  updatedAt: number
}

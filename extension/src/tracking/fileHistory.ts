import { UNKNOWN_FILENAME } from "../shared/constants"
import type { CourseData, Resource } from "types"

import { MAX_MISSING_ITEMS_PER_PAGE } from "./missingItems"

const FILE_RESOURCE_TYPES: string[] = ["file", "pluginfile"]

type Href = string
type FileKey = string

function hasReadableFileName(resource: Resource): boolean {
  const hasName = resource.name.trim() !== ""
  return hasName && resource.name !== UNKNOWN_FILENAME
}

function getFileKey(resource: Resource): FileKey | undefined {
  const isFile = FILE_RESOURCE_TYPES.includes(resource.type)
  if (!isFile || !hasReadableFileName(resource)) {
    return undefined
  }

  const { type, section, partOfFolder, subfolders = [], name } = resource
  return JSON.stringify([type, section, partOfFolder, ...subfolders, name])
}

function getFileKeysByHref(resources: Resource[]): Map<Href, FileKey> {
  const fileKeysByHref = new Map<Href, FileKey>()
  for (const resource of resources) {
    const fileKey = getFileKey(resource)
    if (fileKey) {
      fileKeysByHref.set(resource.href, fileKey)
    }
  }
  return fileKeysByHref
}

function getHrefsOfUniqueFileKeys(fileKeysByHref: Iterable<[Href, FileKey]>): Map<FileKey, Href> {
  const hrefsByFileKey = new Map<FileKey, Href[]>()
  for (const [href, fileKey] of fileKeysByHref) {
    const hrefsWithSameFileKey = hrefsByFileKey.get(fileKey) ?? []
    hrefsByFileKey.set(fileKey, [...hrefsWithSameFileKey, href])
  }

  const hrefsOfUniqueFileKeys = new Map<FileKey, Href>()
  for (const [fileKey, hrefs] of hrefsByFileKey) {
    const isUnique = hrefs.length === 1
    if (isUnique) {
      hrefsOfUniqueFileKeys.set(fileKey, hrefs[0])
    }
  }
  return hrefsOfUniqueFileKeys
}

/**
 * Returns the files that replace a file seen earlier, as a map from the new address to the
 * address of the file it replaces. A file counts as a replacement when its name is unique in
 * its section and folder, its address is unknown and the earlier file with that name is gone.
 */
export function getOriginalHrefsByReplacementHref(
  resources: Resource[],
  stored: CourseData
): Map<Href, Href> {
  const storedFileKeysByHref = stored.seenFileKeys ?? {}
  const previousHrefs = getHrefsOfUniqueFileKeys(Object.entries(storedFileKeysByHref))
  const currentHrefs = getHrefsOfUniqueFileKeys(getFileKeysByHref(resources))

  const visibleHrefs = new Set(resources.map((resource) => resource.href))
  const knownHrefs = new Set([
    ...stored.seenResources,
    ...stored.newResources,
    ...Object.keys(storedFileKeysByHref),
  ])

  const originalHrefsByReplacementHref = new Map<Href, Href>()
  for (const [fileKey, currentHref] of currentHrefs) {
    const originalHref = previousHrefs.get(fileKey)
    if (!originalHref) continue

    const isUnknownHref = !knownHrefs.has(currentHref)
    const isOriginalGone = !visibleHrefs.has(originalHref)
    if (isUnknownHref && isOriginalGone) {
      originalHrefsByReplacementHref.set(currentHref, originalHref)
    }
  }
  return originalHrefsByReplacementHref
}

/**
 * Returns the file names to remember, keyed by address. Files that are no longer on the page
 * are remembered too, up to a limit, so that they stay seen when they come back.
 */
export function getSeenFileKeys(
  stored: CourseData | undefined,
  seenResources: Resource[],
  originalHrefsByReplacementHref = new Map<Href, Href>()
): Record<Href, FileKey> | undefined {
  const missingFileKeysByHref = new Map(Object.entries(stored?.seenFileKeys ?? {}))
  for (const resource of seenResources) {
    const replacedHref = originalHrefsByReplacementHref.get(resource.href)
    if (replacedHref) {
      missingFileKeysByHref.delete(replacedHref)
    }
    missingFileKeysByHref.delete(resource.href)
  }

  const rememberedMissingFiles = Array.from(missingFileKeysByHref).slice(
    -MAX_MISSING_ITEMS_PER_PAGE
  )
  const visibleFileKeysByHref = getFileKeysByHref(seenResources)
  const hasNothingToRemember =
    rememberedMissingFiles.length === 0 && visibleFileKeysByHref.size === 0
  if (hasNothingToRemember) {
    return undefined
  }

  return Object.fromEntries([...rememberedMissingFiles, ...visibleFileKeysByHref])
}

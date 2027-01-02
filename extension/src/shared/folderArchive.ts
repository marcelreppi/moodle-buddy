import type { FolderResource, Resource } from "@types"

function getResourceSelectionKey(resource: Resource): string {
  return `${resource.href}\0${resource.resourceIndex}\0${resource.folderArchiveURL ?? ""}`
}

/**
 * The ZIP files that can be saved in place of their files. Moodle's ZIP file always contains the
 * whole folder, so it only replaces the files when every one of them is selected.
 */
function getFullySelectedFolderArchiveURLs(
  listedResources: Resource[],
  selectedResources: Resource[]
): Set<string> {
  const selectedKeys = new Set(selectedResources.map(getResourceSelectionKey))
  const folderArchiveURLs = new Set<string>()
  const partlySelectedFolderArchiveURLs = new Set<string>()

  for (const resource of listedResources) {
    const { folderArchiveURL } = resource
    if (folderArchiveURL === undefined) {
      continue
    }

    folderArchiveURLs.add(folderArchiveURL)
    if (!selectedKeys.has(getResourceSelectionKey(resource))) {
      partlySelectedFolderArchiveURLs.add(folderArchiveURL)
    }
  }

  return new Set(
    [...folderArchiveURLs].filter(
      (folderArchiveURL) => !partlySelectedFolderArchiveURLs.has(folderArchiveURL)
    )
  )
}

function createFolderArchive(file: Resource, folderArchiveURL: string): FolderResource {
  return {
    href: folderArchiveURL,
    name: file.partOfFolder ?? file.name,
    type: "folder",
    isInline: true,
    section: file.section,
    sectionIndex: file.sectionIndex,
    resourceIndex: file.resourceIndex,
    isNew: false,
    isUpdated: false,
  }
}

/** What to download for a selection: a folder whose files are all selected becomes its ZIP file. */
export function replaceFilesWithFolderArchives(
  listedResources: Resource[],
  selectedResources: Resource[]
): Resource[] {
  const savedFolderArchiveURLs = getFullySelectedFolderArchiveURLs(
    listedResources,
    selectedResources
  )
  const addedFolderArchiveURLs = new Set<string>()
  const resourcesToDownload: Resource[] = []

  for (const resource of selectedResources) {
    const { folderArchiveURL } = resource
    const isSavedAsFolderArchive =
      folderArchiveURL !== undefined && savedFolderArchiveURLs.has(folderArchiveURL)
    if (!isSavedAsFolderArchive) {
      resourcesToDownload.push(resource)
      continue
    }

    if (!addedFolderArchiveURLs.has(folderArchiveURL)) {
      addedFolderArchiveURLs.add(folderArchiveURL)
      resourcesToDownload.push(createFolderArchive(resource, folderArchiveURL))
    }
  }

  return resourcesToDownload
}

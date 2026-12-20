const FOLDER_PAGE_BODY_ID = "page-mod-folder-view"
const FOLDER_PAGE_PATH_REGEX = /\/mod\/folder\/view\.php$/i
const QUERY_OR_FRAGMENT_REGEX = /[?#]/

// "/pluginfile.php/<context>/mod_folder/content/<revision>/<subfolders>/<file name>"
const FOLDER_FILE_PATH_REGEX = /\/pluginfile\.php\/\d+\/mod_folder\/content\/\d+\/(.+)$/

function getAddressWithoutQuery(href: string): string {
  return href.split(QUERY_OR_FRAGMENT_REGEX)[0]
}

export function isFolderPageBodyId(bodyId: string): boolean {
  return bodyId === FOLDER_PAGE_BODY_ID
}

export function isFolderPageAddress(href: string): boolean {
  return FOLDER_PAGE_PATH_REGEX.test(getAddressWithoutQuery(href))
}

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

/**
 * The subfolders that lead to a file inside a Moodle folder, outermost first. Moodle writes them
 * into the address of the file, which reads the same in every version and theme, unlike the
 * file tree of the folder page.
 */
export function parseSubfoldersFromFolderFileURL(href: string): string[] {
  const pathInsideFolder = getAddressWithoutQuery(href).match(FOLDER_FILE_PATH_REGEX)?.[1]
  if (pathInsideFolder === undefined) {
    return []
  }

  const segments = pathInsideFolder.split("/")
  const subfolderSegments = segments.slice(0, -1)
  return subfolderSegments.map(decodePathSegment).filter((subfolder) => subfolder !== "")
}

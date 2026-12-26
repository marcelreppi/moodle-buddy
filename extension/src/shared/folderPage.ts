const QUERY_OR_FRAGMENT_REGEX = /[?#]/

// "/pluginfile.php/<context>/mod_folder/content/<revision>/<subfolders>/<file name>"
const FOLDER_FILE_PATH_REGEX = /\/pluginfile\.php\/\d+\/mod_folder\/content\/\d+\/(.+)$/

function getAddressWithoutQuery(href: string): string {
  return href.split(QUERY_OR_FRAGMENT_REGEX)[0]
}

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

export function isFolderFileURL(href: string): boolean {
  return FOLDER_FILE_PATH_REGEX.test(getAddressWithoutQuery(href))
}

export function parseSubfoldersFromFolderFileURL(href: string): string[] {
  const pathInsideFolder = getAddressWithoutQuery(href).match(FOLDER_FILE_PATH_REGEX)?.[1]
  if (pathInsideFolder === undefined) {
    return []
  }

  const segments = pathInsideFolder.split("/")
  const subfolderSegments = segments.slice(0, -1)
  return subfolderSegments.map(decodePathSegment).filter((subfolder) => subfolder !== "")
}

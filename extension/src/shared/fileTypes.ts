export const FILE_TYPES = {
  PDF: "PDF",
  DOCUMENT: "DOCUMENT",
  PRESENTATION: "PRESENTATION",
  SPREADSHEET: "SPREADSHEET",
  ARCHIVE: "ARCHIVE",
  VIDEO: "VIDEO",
  AUDIO: "AUDIO",
  IMAGE: "IMAGE",
  TEXT: "TEXT",
  MARKUP: "MARKUP",
  SOURCE_CODE: "SOURCE_CODE",
  DATABASE: "DATABASE",
  EBOOK: "EBOOK",
} as const

export type FileType = keyof typeof FILE_TYPES

interface FileTypeDefinition {
  label: string
  /**
   * Icon names from lib/classes/filetypes.php of Moodle 3.9 to 5.3. Older versions have more
   * icons per family (writer, jpeg, mpeg, base) than Moodle 4.3 and later (document, image,
   * video, database). Generic icons such as unknown and folder say nothing about the format and
   * are left out.
   */
  moodleIcons: string[]
  extensions: string[]
  searchWords: string[]
}

const FILE_TYPE_DEFINITIONS: Record<FileType, FileTypeDefinition> = {
  PDF: {
    label: "PDF",
    moodleIcons: ["pdf"],
    extensions: ["pdf"],
    searchWords: ["pdf"],
  },
  DOCUMENT: {
    label: "Document",
    moodleIcons: ["document", "writer"],
    extensions: ["doc", "docx", "docm", "dot", "dotx", "odt", "ott", "rtf", "pages"],
    searchWords: ["document", "word"],
  },
  PRESENTATION: {
    label: "Presentation",
    moodleIcons: ["powerpoint", "impress"],
    extensions: ["ppt", "pptx", "pptm", "pps", "ppsx", "pot", "potx", "odp", "otp", "key"],
    searchWords: ["presentation", "powerpoint", "slides"],
  },
  SPREADSHEET: {
    label: "Spreadsheet",
    moodleIcons: ["spreadsheet", "calc"],
    extensions: ["xls", "xlsx", "xlsm", "xlsb", "xlt", "xltx", "ods", "ots", "csv", "tsv"],
    searchWords: ["spreadsheet", "excel"],
  },
  ARCHIVE: {
    label: "Archive",
    moodleIcons: ["archive"],
    extensions: ["zip", "7z", "rar", "tar", "gz", "tgz", "bz2"],
    searchWords: ["archive"],
  },
  VIDEO: {
    label: "Video",
    moodleIcons: ["video", "mpeg", "avi", "quicktime", "wmv"],
    extensions: ["mp4", "m4v", "mov", "avi", "mkv", "webm", "wmv", "mpg", "mpeg", "flv"],
    searchWords: ["video"],
  },
  AUDIO: {
    label: "Audio",
    moodleIcons: ["audio", "mp3", "wav"],
    extensions: ["mp3", "wav", "ogg", "oga", "m4a", "flac", "aac", "wma"],
    searchWords: ["audio"],
  },
  IMAGE: {
    label: "Image",
    moodleIcons: ["image", "jpeg", "png", "gif", "bmp", "tiff", "psd", "eps"],
    extensions: ["jpg", "jpeg", "png", "gif", "bmp", "svg", "tif", "tiff", "webp", "psd", "eps"],
    searchWords: ["image", "picture"],
  },
  TEXT: {
    label: "Text",
    moodleIcons: ["text"],
    extensions: ["txt"],
    searchWords: ["text"],
  },
  MARKUP: {
    label: "Markup",
    moodleIcons: ["markup", "html"],
    extensions: ["html", "htm", "xml"],
    searchWords: ["markup"],
  },
  SOURCE_CODE: {
    label: "Source code",
    moodleIcons: ["sourcecode", "json"],
    extensions: ["json", "c", "cpp", "h", "java", "py", "js", "php", "css", "sql", "sh"],
    searchWords: ["sourcecode", "code"],
  },
  DATABASE: {
    label: "Database",
    moodleIcons: ["database", "base"],
    extensions: ["mdb", "accdb", "odb", "sqlite"],
    searchWords: ["database"],
  },
  EBOOK: {
    label: "E-book",
    moodleIcons: ["epub"],
    extensions: ["epub", "mobi"],
    searchWords: ["ebook"],
  },
}

function mapToFileType(pickKeys: (definition: FileTypeDefinition) => string[]) {
  const fileTypeByKey = new Map<string, FileType>()
  for (const fileType of Object.values(FILE_TYPES)) {
    for (const key of pickKeys(FILE_TYPE_DEFINITIONS[fileType])) {
      fileTypeByKey.set(key, fileType)
    }
  }
  return fileTypeByKey
}

const FILE_TYPE_BY_MOODLE_ICON = mapToFileType((definition) => definition.moodleIcons)
const FILE_TYPE_BY_EXTENSION = mapToFileType((definition) => definition.extensions)

// Moodle up to 4.2 appends the size to the icon name (pdf-24), some themes "monologo"
const MOODLE_ICON_SUFFIX = /-(?:\d+|monologo)$/
const FILE_EXTENSION = /\.([a-z0-9]+)$/

export function getFileTypeOfMoodleIcon(iconName: string): FileType | undefined {
  const iconWithoutSuffix = iconName.toLowerCase().replace(MOODLE_ICON_SUFFIX, "")
  return FILE_TYPE_BY_MOODLE_ICON.get(iconWithoutSuffix)
}

export function getFileTypeOfFileName(fileName: string): FileType | undefined {
  const extension = fileName.trim().toLowerCase().match(FILE_EXTENSION)?.[1]
  if (extension === undefined) {
    return undefined
  }

  return FILE_TYPE_BY_EXTENSION.get(extension)
}

export function getLabelOfFileType(fileType: FileType): string {
  return FILE_TYPE_DEFINITIONS[fileType].label
}

export function getSearchTermsOfFileType(fileType: FileType): string[] {
  const { searchWords, extensions } = FILE_TYPE_DEFINITIONS[fileType]
  return [...new Set([...searchWords, ...extensions])]
}

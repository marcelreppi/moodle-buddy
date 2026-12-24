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
  /**
   * Icon names from lib/classes/filetypes.php of Moodle 3.9 to 5.3. Older versions have more
   * icons per family (writer, jpeg, mpeg, base) than Moodle 4.3 and later (document, image,
   * video, database). Generic icons such as unknown and folder say nothing about the format and
   * are left out.
   */
  moodleIcons: string[]
  extensions: string[]
  /** What a student may type into the search besides an icon name or an extension. */
  searchWords: string[]
}

const FILE_TYPE_DEFINITIONS: Record<FileType, FileTypeDefinition> = {
  PDF: {
    moodleIcons: ["pdf"],
    extensions: ["pdf"],
    searchWords: [],
  },
  DOCUMENT: {
    moodleIcons: ["document", "writer"],
    extensions: ["doc", "docx", "docm", "dot", "dotx", "odt", "ott", "rtf", "pages"],
    searchWords: ["word"],
  },
  PRESENTATION: {
    moodleIcons: ["powerpoint", "impress"],
    extensions: ["ppt", "pptx", "pptm", "pps", "ppsx", "pot", "potx", "odp", "otp", "key"],
    searchWords: ["presentation"],
  },
  SPREADSHEET: {
    moodleIcons: ["spreadsheet", "calc"],
    extensions: ["xls", "xlsx", "xlsm", "xlsb", "xlt", "xltx", "ods", "ots", "csv", "tsv"],
    searchWords: ["excel"],
  },
  ARCHIVE: {
    moodleIcons: ["archive"],
    extensions: ["zip", "7z", "rar", "tar", "gz", "tgz", "bz2"],
    searchWords: [],
  },
  VIDEO: {
    moodleIcons: ["video", "mpeg", "avi", "quicktime", "wmv"],
    extensions: ["mp4", "m4v", "mov", "avi", "mkv", "webm", "wmv", "mpg", "mpeg", "flv"],
    searchWords: [],
  },
  AUDIO: {
    moodleIcons: ["audio", "mp3", "wav"],
    extensions: ["mp3", "wav", "ogg", "oga", "m4a", "flac", "aac", "wma"],
    searchWords: [],
  },
  IMAGE: {
    moodleIcons: ["image", "jpeg", "png", "gif", "bmp", "tiff", "psd", "eps"],
    extensions: ["jpg", "jpeg", "png", "gif", "bmp", "svg", "tif", "tiff", "webp", "psd", "eps"],
    searchWords: ["picture"],
  },
  TEXT: {
    moodleIcons: ["text"],
    extensions: ["txt"],
    searchWords: [],
  },
  MARKUP: {
    moodleIcons: ["markup", "html"],
    extensions: ["html", "htm", "xml"],
    searchWords: [],
  },
  SOURCE_CODE: {
    moodleIcons: ["sourcecode", "json"],
    extensions: ["json", "c", "cpp", "h", "java", "py", "js", "php", "css", "sql", "sh"],
    searchWords: ["code"],
  },
  DATABASE: {
    moodleIcons: ["database", "base"],
    extensions: ["mdb", "accdb", "odb", "sqlite"],
    searchWords: [],
  },
  EBOOK: {
    moodleIcons: ["epub"],
    extensions: ["epub", "mobi"],
    searchWords: [],
  },
}

const FILE_TYPE_ENTRIES = Object.entries(FILE_TYPE_DEFINITIONS) as [FileType, FileTypeDefinition][]

function mapToFileType(pickKeys: (definition: FileTypeDefinition) => string[]) {
  const fileTypeByKey = new Map<string, FileType>()
  for (const [fileType, definition] of FILE_TYPE_ENTRIES) {
    for (const key of pickKeys(definition)) {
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
  if (extension === undefined) return undefined

  return FILE_TYPE_BY_EXTENSION.get(extension)
}

export function getSearchTermsOfFileType(fileType: FileType): string[] {
  const { moodleIcons, extensions, searchWords } = FILE_TYPE_DEFINITIONS[fileType]
  const fileTypeAsWords = fileType.toLowerCase().replace("_", " ")
  return [fileTypeAsWords, ...moodleIcons, ...extensions, ...searchWords]
}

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
  otherSearchWords: string[]
}

const FILE_TYPE_DEFINITIONS: Record<FileType, FileTypeDefinition> = {
  PDF: {
    moodleIcons: ["pdf"],
    extensions: ["pdf"],
    otherSearchWords: [],
  },
  DOCUMENT: {
    moodleIcons: ["document", "writer"],
    extensions: ["doc", "docx", "docm", "dot", "dotx", "odt", "ott", "rtf", "pages"],
    otherSearchWords: ["word"],
  },
  PRESENTATION: {
    moodleIcons: ["powerpoint", "impress"],
    extensions: ["ppt", "pptx", "pptm", "pps", "ppsx", "pot", "potx", "odp", "otp", "key"],
    otherSearchWords: ["presentation"],
  },
  SPREADSHEET: {
    moodleIcons: ["spreadsheet", "calc"],
    extensions: ["xls", "xlsx", "xlsm", "xlsb", "xlt", "xltx", "ods", "ots", "csv", "tsv"],
    otherSearchWords: ["excel"],
  },
  ARCHIVE: {
    moodleIcons: ["archive"],
    extensions: ["zip", "7z", "rar", "tar", "gz", "tgz", "bz2"],
    otherSearchWords: [],
  },
  VIDEO: {
    moodleIcons: ["video", "mpeg", "avi", "quicktime", "wmv"],
    extensions: ["mp4", "m4v", "mov", "avi", "mkv", "webm", "wmv", "mpg", "mpeg", "flv"],
    otherSearchWords: [],
  },
  AUDIO: {
    moodleIcons: ["audio", "mp3", "wav"],
    extensions: ["mp3", "wav", "ogg", "oga", "m4a", "flac", "aac", "wma"],
    otherSearchWords: [],
  },
  IMAGE: {
    moodleIcons: ["image", "jpeg", "png", "gif", "bmp", "tiff", "psd", "eps"],
    extensions: ["jpg", "jpeg", "png", "gif", "bmp", "svg", "tif", "tiff", "webp", "psd", "eps"],
    otherSearchWords: ["picture"],
  },
  TEXT: {
    moodleIcons: ["text"],
    extensions: ["txt"],
    otherSearchWords: [],
  },
  MARKUP: {
    moodleIcons: ["markup", "html"],
    extensions: ["html", "htm", "xml"],
    otherSearchWords: [],
  },
  SOURCE_CODE: {
    moodleIcons: ["sourcecode", "json"],
    extensions: ["json", "c", "cpp", "h", "java", "py", "js", "php", "css", "sql", "sh"],
    otherSearchWords: ["code"],
  },
  DATABASE: {
    moodleIcons: ["database", "base"],
    extensions: ["mdb", "accdb", "odb", "sqlite"],
    otherSearchWords: [],
  },
  EBOOK: {
    moodleIcons: ["epub"],
    extensions: ["epub", "mobi"],
    otherSearchWords: [],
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
const WORD_SEPARATOR_OF_FILE_TYPE = "_"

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

export function getSearchTermsOfFileType(fileType: FileType): string[] {
  const { moodleIcons, extensions, otherSearchWords } = FILE_TYPE_DEFINITIONS[fileType]
  const fileTypeAsWords = fileType.toLowerCase().replace(WORD_SEPARATOR_OF_FILE_TYPE, " ")
  return [...new Set([fileTypeAsWords, ...moodleIcons, ...extensions, ...otherSearchWords])]
}

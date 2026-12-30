// A domain label can be up to 63 characters long (e.g. ".university", ".international")
export const validURLRegex =
  /https?:\/\/((www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,63}\b|localhost(:\d+)?)/gi

type URLRegexType =
  | "login"
  | "dashboard"
  | "course"
  | "courseResources"
  | "videoservice"
  | "file"
  | "folder"
  | "pluginfile"
  | "url"
  | "activity"

const allRegexes: Record<URLRegexType, RegExp> = {
  login: /\/login\/index.php/gi,
  dashboard: /\/my/gi,
  course: /\/course\/(view|section)\.php\?id=[0-9]*/gi,
  courseResources: /\/course\/resources\.php\?id=[0-9]*/gi,
  videoservice: /\/mod\/videoservice\/view\.php/gi,
  file: /\/mod\/resource\/view\.php\?id=[0-9]*/gi,
  folder: /\/mod\/folder\/view\.php\?id=[0-9]*/gi,
  pluginfile: /\/pluginfile\.php([-a-zA-Z0-9()@:%_\+.~#?&//=]*)/,
  url: /\/mod\/url\/view\.php\?id=[0-9]*/gi,
  activity: /\/mod\/(?!resource|folder)[A-z]*\/.*\.php.*/gi,
}

// A port and the folder Moodle is installed in. Limited to characters of a URL path and stopped
// before the start of another address, so that a match in HTML stays inside one address.
const PATH_BEFORE_PAGE_REGEX = /(?:(?!https?:\/\/)[-a-zA-Z0-9._~%!$&()*+,;=:@\/])*/

export function getURLRegex(type: URLRegexType): RegExp {
  const baseUrlRegex = validURLRegex.source
  const typeSpecificRegex = allRegexes[type].source
  const regex = `${baseUrlRegex}${PATH_BEFORE_PAGE_REGEX.source}${typeSpecificRegex}`
  return new RegExp(regex, "gi")
}

export function getMoodleBaseURL(string: string): string {
  // The dashboard pattern comes last because "/my" also starts folder names like "/mymoodle"
  const { dashboard, ...otherRegexes } = allRegexes
  for (const regex of [...Object.values(otherRegexes), dashboard]) {
    // A path never starts right after a slash, which rules out the "//" after the protocol
    const baseURLRegex = new RegExp(`.*(?<!\\/)(?=${regex.source})`)
    const match = string.match(baseURLRegex)
    if (match) {
      return match[0]
    }
  }

  return ""
}

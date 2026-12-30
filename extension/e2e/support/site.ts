import fs from "node:fs"
import path from "node:path"

/** Origin under which the fake Moodle is reachable inside the test browser. */
export const MOODLE_HOST = "moodle.test"
export const MOODLE_ORIGIN = `http://${MOODLE_HOST}`

export function moodleUrl(pathAndQuery: string): string {
  return `${MOODLE_ORIGIN}${pathAndQuery}`
}

export type PageType =
  "course" | "activity" | "folder" | "dashboard" | "videoservice" | "unsupported"

export interface SitePage {
  /** Path and query below the Moodle origin, e.g. `/course/view.php?id=101` */
  path: string
  /** HTML file relative to the fixture directory */
  file: string
  /** What the extension is expected to detect on this page */
  type: PageType
  /** Set for supported pages that legitimately contain nothing to download */
  allowEmpty: boolean
}

export interface Site {
  dir: string
  /** True when the directory has a `site.json` describing its pages */
  hasManifest: boolean
  /** Origin (including a possible sub directory) that the saved pages were served from */
  origin?: string
  pages: SitePage[]
  /** Course module id → name of the file that `/mod/resource/view.php?id=` redirects to */
  resources: Record<string, string>
  /** Course module id → external URL that `/mod/url/view.php?id=` redirects to */
  urls: Record<string, string>
}

interface Manifest {
  origin?: string
  pages?: Array<Partial<SitePage> & Pick<SitePage, "path" | "file">>
  resources?: Record<string, string>
  urls?: Record<string, string>
}

const DEFAULT_FIXTURE_DIR = path.resolve(__dirname, "..", "fixtures", "moodle")

/** Directory with the saved Moodle pages: `MB_E2E_FIXTURES` or the fixtures of this repository. */
export function getFixtureDir(): string {
  const fromEnv = process.env.MB_E2E_FIXTURES
  return fromEnv ? path.resolve(fromEnv) : DEFAULT_FIXTURE_DIR
}

export function usesDefaultFixtures(): boolean {
  return getFixtureDir() === DEFAULT_FIXTURE_DIR
}

function listHtmlFiles(dir: string, base = dir): string[] {
  const files: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue

    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...listHtmlFiles(fullPath, base))
    } else if (/\.html?$/i.test(entry.name)) {
      files.push(path.relative(base, fullPath).split(path.sep).join("/"))
    }
  }
  return files.sort()
}

function getBodyAttribute(html: string, attribute: string): string {
  const bodyTag = html.match(/<body\b[^>]*>/i)?.[0] ?? ""
  const match = bodyTag.match(new RegExp(`\\b${attribute}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"))
  return match?.[1] ?? match?.[2] ?? ""
}

/**
 * Works out the Moodle URL and page type of a saved page that is not described by a manifest.
 *
 * Moodle writes the script that rendered a page into the id of the body element
 * (`page-course-view-topics`, `page-mod-assign-view`, `page-my-index`) and the course and course
 * module ids into its classes. Saved pages without these hints fall back to the file name.
 */
function inferPage(file: string, html: string, index: number): Omit<SitePage, "allowEmpty"> {
  const bodyId = getBodyAttribute(html, "id")
  const bodyClass = getBodyAttribute(html, "class")
  const courseId = bodyClass.match(/\bcourse-(\d+)\b/)?.[1]
  const moduleId = bodyClass.match(/\bcmid-(\d+)\b/)?.[1]
  const fallbackId = String(900000 + index)
  const fileName = (file.split("/").pop() ?? file).toLowerCase()

  if (/^page-my-/.test(bodyId)) {
    return { file, type: "dashboard", path: "/my/" }
  }

  if (/^page-course-view-section/.test(bodyId)) {
    const sectionId = html.match(/<li[^>]*\bid="section-\d+"[^>]*\bdata-id="(\d+)"/)?.[1]
    return { file, type: "course", path: `/course/section.php?id=${sectionId ?? fallbackId}` }
  }

  if (/^page-course-view/.test(bodyId)) {
    return { file, type: "course", path: `/course/view.php?id=${courseId ?? fallbackId}` }
  }

  const modMatch = bodyId.match(/^page-mod-([a-z0-9]+)-(.+)$/)
  if (modMatch) {
    const [, mod, script] = modMatch
    const type: PageType =
      mod === "videoservice"
        ? "videoservice"
        : mod === "resource" || mod === "folder"
          ? "unsupported"
          : "activity"
    return { file, type, path: `/mod/${mod}/${script}.php?id=${moduleId ?? fallbackId}` }
  }

  if (bodyId === "") {
    // No hint from Moodle: go by the file name
    if (fileName.includes("dashboard")) return { file, type: "dashboard", path: "/my/" }
    if (fileName.includes("section")) {
      return { file, type: "course", path: `/course/section.php?id=${fallbackId}` }
    }
    if (fileName.includes("course")) {
      return { file, type: "course", path: `/course/view.php?id=${fallbackId}` }
    }
    if (fileName.includes("activity")) {
      return { file, type: "activity", path: `/mod/assign/view.php?id=${fallbackId}` }
    }
  }

  return { file, type: "unsupported", path: `/saved-page/${index}.php` }
}

function inferPages(dir: string): SitePage[] {
  const usedPaths = new Set<string>()

  return listHtmlFiles(dir).map((file, index) => {
    const html = fs.readFileSync(path.join(dir, file), "utf8")
    const page = inferPage(file, html, index)

    // Several saved pages can claim the same URL (for example two dashboards)
    let uniquePath = page.path
    for (let n = 2; usedPaths.has(uniquePath); n++) {
      const separator = page.path.includes("?") ? "&" : "?"
      uniquePath = `${page.path}${separator}copy=${n}`
    }
    usedPaths.add(uniquePath)

    return { ...page, path: uniquePath, allowEmpty: false }
  })
}

export function loadSite(dir = getFixtureDir()): Site {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error(`Fixture directory ${dir} does not exist`)
  }

  const manifestPath = path.join(dir, "site.json")
  if (!fs.existsSync(manifestPath)) {
    return { dir, hasManifest: false, pages: inferPages(dir), resources: {}, urls: {} }
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Manifest
  const pages = (manifest.pages ?? []).map((page) => ({
    path: page.path,
    file: page.file,
    type: page.type ?? "unsupported",
    allowEmpty: page.allowEmpty ?? false,
  }))

  return {
    dir,
    hasManifest: true,
    origin: manifest.origin,
    pages,
    resources: manifest.resources ?? {},
    urls: manifest.urls ?? {},
  }
}

/** The origin a saved page was served from, read from Moodle's own page configuration. */
function detectOrigin(html: string): string | undefined {
  const wwwroot = html.match(/"wwwroot"\s*:\s*"([^"]+)"/)?.[1]
  if (wwwroot) return wwwroot.replace(/\\\//g, "/")

  const counts = new Map<string, number>()
  const urlRegex = /(https?:\/\/[^/"'\s<>]+)\/(?:mod|course|pluginfile\.php|theme|my)\b/g
  for (const match of html.matchAll(urlRegex)) {
    counts.set(match[1], (counts.get(match[1]) ?? 0) + 1)
  }

  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}

/** Points every link of a saved page to the fake Moodle. */
export function rewriteOrigin(html: string, origin: string | undefined): string {
  const from = (origin ?? detectOrigin(html))?.replace(/\/$/, "")
  if (!from || from === MOODLE_ORIGIN) return html

  return html
    .split(from)
    .join(MOODLE_ORIGIN)
    .split(from.replace(/\//g, "\\/"))
    .join(MOODLE_ORIGIN.replace(/\//g, "\\/"))
    .split(encodeURIComponent(from))
    .join(encodeURIComponent(MOODLE_ORIGIN))
}

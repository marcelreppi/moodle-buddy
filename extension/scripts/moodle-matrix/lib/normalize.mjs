/**
 * Makes a captured page byte-stable: two captures of the same Moodle version must produce
 * identical files, whenever they are taken. Works on the HTML text and leaves the element
 * tree that the parser reads untouched, apart from the replaced values.
 */

const FIXED_SESSKEY = "MATRIXSESSKEY"
const FIXED_TIME = "1700000000"

/** How far around the capture a ten digit number is treated as a timestamp or revision. */
const TIME_WINDOW_SECONDS = 400 * 24 * 60 * 60

const TRIMMED_SCRIPT = "/* inline script removed by moodle-matrix */"

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * Empties inline scripts. They make up a large part of every Moodle page and are full of
 * per-request values, but hold nothing the parser reads, with one exception: the M.cfg
 * object carries the session key and context id (used for the Tiles format). Of the block
 * that defines it, only that assignment is kept.
 */
function trimInlineScripts(html) {
  return html.replace(
    /(<script\b(?![^>]*\bsrc=)[^>]*>)([\s\S]*?)(<\/script>)/gi,
    (match, open, content, close) => {
      if (content.trim() === "") return match
      const config = content.match(/\bM\.cfg\s*=\s*\{.*?\};/)
      return `${open}${TRIMMED_SCRIPT}${config ? `\nvar M = {}; ${config[0]}\n` : ""}${close}`
    }
  )
}

/**
 * Moodle derives element ids from PHP's uniqid(): thirteen hex digits that start with the
 * current time in seconds. Every such value generated during the capture is replaced with a
 * counter in order of first appearance. Ids are often glued to a prefix or to each other
 * ("single_select6753a1b2c3d4e"), so every position inside a run of hex digits is tried.
 */
function replaceUniqueIds(html, capturedAt) {
  const from = capturedAt - 15 * 60
  const to = capturedAt + 60 * 60
  const seen = new Map()
  const replaced = html.replace(/[0-9a-f]{13,}/g, (run) => {
    let result = ""
    let index = 0
    while (index < run.length) {
      const candidate = run.slice(index, index + 13)
      const seconds = candidate.length === 13 ? parseInt(candidate.slice(0, 8), 16) : NaN
      if (seconds >= from && seconds <= to) {
        if (!seen.has(candidate)) seen.set(candidate, `u${String(seen.size + 1).padStart(12, "0")}`)
        result += seen.get(candidate)
        index += 13
      } else {
        result += run[index]
        index += 1
      }
    }
    return result
  })
  // uniqid('', true) appends random digits ("more entropy"), with or without the dot.
  return replaced.replace(
    /(u\d{12}\.?)(\d{8,10})(?![0-9a-f])/g,
    (match, id, entropy) => id + "0".repeat(entropy.length)
  )
}

/**
 * Cache revisions (theme, JavaScript, language, templates) and "now" style timestamps are
 * ten digit Unix times close to the capture. Seeded dates are years away and are kept.
 */
function replaceTimestamps(html, capturedAt) {
  const from = capturedAt - TIME_WINDOW_SECONDS
  const to = capturedAt + TIME_WINDOW_SECONDS
  return html.replace(/(?<![0-9])1[0-9]{9}(?:[0-9]{3})?(?![0-9])/g, (candidate) => {
    const seconds = Number(candidate.slice(0, 10))
    if (seconds < from || seconds > to) return candidate
    return candidate.length === 13 ? `${FIXED_TIME}000` : FIXED_TIME
  })
}

/**
 * The footer links to the mobile app with the exact Moodle version, which changes with every
 * weekly build of a branch. The version of a capture is recorded in source.json instead.
 */
function replaceMoodleVersion(html) {
  return html.replace(/(?<=download\.moodle\.org\/mobile\?version=)[\d.]+/g, "0")
}

/**
 * Moodle's templates indent deeply: more than half of a course page is leading whitespace.
 * Indentation and empty lines are dropped. This only shortens whitespace between tags and
 * at the start of text lines, which the parser trims anyway.
 */
function stripIndentation(html) {
  return html.replace(/^[ \t]+/gm, "").replace(/\n{2,}/g, "\n")
}

/**
 * @param {string} html page as served by Moodle
 * @param {{ sesskey: string, capturedAt: number }} context session key of the capturing
 *   session and the time the capture started, in Unix seconds
 */
export function normalizePage(html, { sesskey, capturedAt }) {
  let result = html.replace(/\r\n/g, "\n")
  result = trimInlineScripts(result)
  result = result.replace(new RegExp(`\\b${escapeRegExp(sesskey)}\\b`, "g"), FIXED_SESSKEY)
  result = replaceUniqueIds(result, capturedAt)
  result = replaceTimestamps(result, capturedAt)
  result = replaceMoodleVersion(result)
  result = stripIndentation(result)
  return result
}

/** Same treatment for JSON answers of Moodle's AJAX services. */
export function normalizeJson(value, context) {
  return JSON.parse(normalizePage(JSON.stringify(value), context))
}

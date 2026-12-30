/**
 * Release preflight. Checks that everything a release needs lines up before anything is built.
 *
 * Usage: node scripts/release/preflight.js <version> [--dry-run]
 *
 * - <version> has to be the version in package.json and package-lock.json
 * - release-notes/v<version>.md has to exist
 * - the tag v<version> must not exist yet and has to be newer than every released version
 *
 * With --dry-run an already released version is reported as a warning instead of an error.
 * The script has no dependencies, so it runs before `npm ci`.
 */
const { execFileSync } = require("child_process")
const fs = require("fs")
const path = require("path")

const ROOT = path.resolve(__dirname, "..", "..")

const args = process.argv.slice(2)
const dryRun = args.includes("--dry-run")
const [version] = args.filter((arg) => !arg.startsWith("--"))

const errors = []
const warnings = []
const softError = (message) => (dryRun ? warnings : errors).push(message)

function git(...gitArgs) {
  return execFileSync("git", gitArgs, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 60_000,
  })
}

function listTags() {
  const tags = new Set(git("tag", "--list").split("\n").filter(Boolean))
  try {
    for (const line of git("ls-remote", "--tags", "--refs", "origin").split("\n")) {
      const tag = line.split("refs/tags/")[1]
      if (tag) tags.add(tag)
    }
  } catch (error) {
    softError(
      `Could not read tags from origin, only local tags were checked (${error.message.split("\n")[0]})`
    )
  }
  return [...tags]
}

function parseVersion(dottedVersion) {
  return dottedVersion.split(".").map(Number)
}

function compareVersions(a, b) {
  const partsA = parseVersion(a)
  const partsB = parseVersion(b)
  for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
    const diff = (partsA[i] ?? 0) - (partsB[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(
    `✖ "${version ?? ""}" is not a version. Pass it as X.Y.Z without a leading "v", e.g. 1.60.0`
  )
  process.exit(1)
}

const tag = `v${version}`

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"))
if (pkg.version !== version) {
  errors.push(
    `package.json is at version ${pkg.version}, but ${version} was requested. Merge the matching release PR first.`
  )
}

const lock = JSON.parse(fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8"))
const lockVersions = [lock.version, lock.packages?.[""]?.version]
if (lockVersions.some((lockVersion) => lockVersion !== pkg.version)) {
  errors.push(
    `package-lock.json is at version ${lockVersions.join(" / ")}, package.json at ${pkg.version}. Run "npm install" and commit the lockfile.`
  )
}

const notesFile = path.join(ROOT, "release-notes", `${tag}.md`)
if (!fs.existsSync(notesFile)) {
  errors.push(`release-notes/${tag}.md does not exist`)
} else if (fs.readFileSync(notesFile, "utf8").trim() === "") {
  errors.push(`release-notes/${tag}.md is empty`)
}

const releasedVersions = listTags()
  .filter((existingTag) => /^v\d+(\.\d+){1,2}$/.test(existingTag))
  .map((existingTag) => existingTag.slice(1))
  .sort(compareVersions)
const latest = releasedVersions[releasedVersions.length - 1]

if (releasedVersions.some((released) => compareVersions(released, version) === 0)) {
  softError(`Tag ${tag} already exists. This version has been released.`)
} else if (latest && compareVersions(version, latest) < 0) {
  softError(
    `${version} is older than the latest released version ${latest}. The stores reject lower versions.`
  )
}

for (const warning of warnings) {
  console.warn(`⚠ ${warning}`)
  if (process.env.GITHUB_ACTIONS === "true")
    console.log(`::warning title=Release preflight::${warning}`)
}

if (errors.length > 0) {
  console.error(`✖ Release preflight for ${tag} failed:`)
  for (const error of errors) console.error(`  - ${error}`)
  process.exit(1)
}

if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `tag=${tag}\n`)
}

console.log(
  `✔ Release preflight for ${tag} passed${dryRun ? " (dry run)" : ""}. Latest released version: ${latest ?? "none"}`
)

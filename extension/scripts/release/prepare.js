const { execFileSync } = require("node:child_process")
const fs = require("node:fs")
const path = require("node:path")
const semver = require("semver")

const ROOT = path.resolve(__dirname, "../..")
const UNRELEASED = "release-notes/unreleased.md"
const HEADING = "# Unreleased"
const VERSION_FILES = ["package.json", "package-lock.json"]
const MAX_VERSION_COMPONENT = 65535

function releaseType(current, target) {
  const isExactVersion = /^\d+\.\d+\.\d+$/.test(target) && semver.valid(target) === target
  if (!isExactVersion || target.split(".").some((part) => Number(part) > MAX_VERSION_COMPONENT)) {
    throw new Error("Usage: npm run release:prepare -- X.Y.Z")
  }
  if (!semver.gt(target, current)) throw new Error(`Version must be newer than ${current}`)
  return semver.diff(current, target)
}

function nextNotes(markdown) {
  const [heading, ...lines] = markdown.split(/\r?\n/)
  if (heading.trim() !== HEADING) throw new Error(`${UNRELEASED} must start with ${HEADING}`)
  const body = lines.join("\n").trim()
  if (!body.split("\n").some((line) => line.trim() && !line.startsWith("#"))) {
    throw new Error(`No release notes in ${UNRELEASED}`)
  }
  return `${body}\n`
}

function prepareRelease(root, target) {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8")
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" }).trim()
  const current = JSON.parse(read("package.json")).version
  const type = releaseType(current, target)
  const tag = `v${target}`
  const destination = `release-notes/${tag}.md`
  if (fs.existsSync(path.join(root, destination)) || git("tag", "--list", tag)) {
    throw new Error(`${tag} already has notes or a tag`)
  }
  const notes = nextNotes(read(UNRELEASED))
  if (git("status", "--porcelain")) {
    throw new Error("Commit your changes before preparing a release")
  }

  const originals = [...VERSION_FILES, UNRELEASED].map((file) => [file, read(file)])
  fs.writeFileSync(path.join(root, destination), notes, { flag: "wx" })
  try {
    execFileSync("npm", ["version", target, "--no-git-tag-version", "--ignore-scripts"], {
      cwd: root,
    })
    fs.writeFileSync(path.join(root, UNRELEASED), `${HEADING}\n`)
    git("add", "--", destination)
    git(
      "commit",
      "--only",
      "-m",
      `Prepare ${type} release ${tag}`,
      "--",
      ...VERSION_FILES,
      UNRELEASED,
      destination
    )
  } catch (error) {
    if (git("ls-files", "--", destination)) git("restore", "--staged", "--", destination)
    fs.unlinkSync(path.join(root, destination))
    for (const [file, contents] of originals) fs.writeFileSync(path.join(root, file), contents)
    throw error
  }
  console.log(`Prepared ${type} release ${tag}. Review the commit before publishing.`)
}

if (require.main === module) {
  try {
    prepareRelease(ROOT, process.argv.slice(2).join(" "))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

module.exports = { prepareRelease, releaseType }

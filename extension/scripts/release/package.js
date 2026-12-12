/**
 * Packages the verified production builds for a release.
 *
 * Usage: npm run verify && node scripts/release/package.js [--allow-dirty]
 *
 * Reads dist/chrome and dist/firefox (written by `npm run verify`) and writes to dist/release:
 *
 * - moodle-buddy-chrome-v<version>.zip    upload for the Chrome Web Store
 * - moodle-buddy-firefox-v<version>.zip   upload for addons.mozilla.org
 * - moodle-buddy-source-v<version>.zip    source code for the addons.mozilla.org review
 * - release-notes.md, amo-metadata.json, SHA256SUMS.txt
 *
 * The source archive is the committed state of the repository (without the website and the
 * test tooling in SOURCE_EXCLUDES) plus the extension/.env file the build used, so a reviewer
 * can reproduce the build exactly.
 * It is only correct if the builds come from a clean checkout, so the script refuses to run
 * with uncommitted changes unless --allow-dirty is passed.
 */
const { execFileSync, execSync, spawnSync } = require("child_process")
const crypto = require("crypto")
const fs = require("fs")
const path = require("path")

const ROOT = path.resolve(__dirname, "..", "..")
const REPO_ROOT = path.resolve(ROOT, "..")
const DIST_DIR = path.join(ROOT, "dist")
const RELEASE_DIR = path.join(DIST_DIR, "release")
const SOURCE_PATHS = ["README.md", "LICENSE", "screenshots", "extension"]
// Not needed to build the extension
const SOURCE_EXCLUDES = [
  "extension/e2e",
  "extension/test/moodle-matrix",
  "extension/scripts/moodle-matrix",
]

const allowDirty = process.argv.includes("--allow-dirty")
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"))
const tag = `v${pkg.version}`

function fail(message) {
  console.error(`✖ ${message}`)
  process.exit(1)
}

function git(...args) {
  return execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" })
}

// --- Preconditions
const dirtyFiles = git("status", "--porcelain").trim()
if (dirtyFiles !== "") {
  const message = `The working tree has uncommitted changes, so the source archive would not match the builds:\n${dirtyFiles}`
  if (!allowDirty) fail(`${message}\nCommit them or pass --allow-dirty.`)
  console.warn(`⚠ ${message}`)
}

for (const target of ["chrome", "firefox"]) {
  const manifestPath = path.join(DIST_DIR, target, "manifest.json")
  if (!fs.existsSync(manifestPath))
    fail(`dist/${target} does not exist. Run "npm run verify" first.`)
  const { version } = JSON.parse(fs.readFileSync(manifestPath, "utf8"))
  if (version !== pkg.version) {
    fail(
      `dist/${target} is version ${version}, package.json is ${pkg.version}. Run "npm run verify" again.`
    )
  }
}

const notesFile = path.join(ROOT, "release-notes", `${tag}.md`)
if (!fs.existsSync(notesFile)) fail(`release-notes/${tag}.md does not exist`)
const releaseNotes = fs.readFileSync(notesFile, "utf8").trim()

fs.rmSync(RELEASE_DIR, { recursive: true, force: true })
fs.mkdirSync(RELEASE_DIR, { recursive: true })

// --- Store packages
for (const target of ["chrome", "firefox"]) {
  const { status } = spawnSync(
    `npx --no-install web-ext build --source-dir "${path.join(DIST_DIR, target)}" --artifacts-dir "${RELEASE_DIR}" --filename "moodle-buddy-${target}-${tag}.zip" --overwrite-dest`,
    { cwd: ROOT, stdio: "inherit", shell: true }
  )
  if (status !== 0) fail(`Packaging the ${target} build failed`)
}

// --- Source archive for the addons.mozilla.org review
const sourceArchive = path.join(RELEASE_DIR, `moodle-buddy-source-${tag}.zip`)
const envFile = path.join(ROOT, ".env")
const includeEnvFile = fs.existsSync(envFile)
git(
  "archive",
  "--format=zip",
  `--output=${sourceArchive}`,
  // --add-file puts the file under the prefix that is active at that point
  ...(includeEnvFile ? ["--prefix=extension/", `--add-file=${envFile}`, "--prefix="] : []),
  "HEAD",
  "--",
  ...SOURCE_PATHS,
  ...SOURCE_EXCLUDES.map((excluded) => `:(exclude)${excluded}`)
)
if (!includeEnvFile) {
  console.warn(
    "⚠ extension/.env does not exist. The builds and the source archive are made without it."
  )
}

// --- Release notes and addons.mozilla.org metadata
fs.writeFileSync(path.join(RELEASE_DIR, "release-notes.md"), `${releaseNotes}\n`)

const npmVersion = execSync("npm --version", { encoding: "utf8" }).trim()
const amoMetadata = {
  version: {
    release_notes: { "en-US": releaseNotes },
    approval_notes: [
      "The extension is bundled with webpack. The source code archive is attached to this version.",
      `This version was built on ${process.platform} with Node.js ${process.version} and npm ${npmVersion}.`,
      "To reproduce the build: cd extension && npm ci && npm run build:ff",
      "The result is written to extension/build. More details are in the Build section of README.md.",
    ].join("\n"),
  },
}
fs.writeFileSync(
  path.join(RELEASE_DIR, "amo-metadata.json"),
  `${JSON.stringify(amoMetadata, null, 2)}\n`
)

// --- Checksums
const zips = fs.readdirSync(RELEASE_DIR).filter((file) => file.endsWith(".zip"))
const checksums = zips.map((file) => {
  const hash = crypto.createHash("sha256").update(fs.readFileSync(path.join(RELEASE_DIR, file)))
  return `${hash.digest("hex")}  ${file}`
})
fs.writeFileSync(path.join(RELEASE_DIR, "SHA256SUMS.txt"), `${checksums.join("\n")}\n`)

console.log(`\n✔ Packaged ${tag} in ${RELEASE_DIR}`)
for (const line of checksums) console.log(`  ${line}`)

if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    ["", `### Packages for ${tag}`, "", "```", ...checksums, "```", ""].join("\n")
  )
}

/**
 * The change-safety gate: `npm run verify`.
 *
 * Runs every check a change has to pass before it is merged or released.
 * CI runs exactly this script, so "green locally" and "green in CI" mean the same thing.
 *
 * Every step runs even if an earlier one failed, so one run reports everything that is broken.
 * The production builds are kept in dist/chrome and dist/firefox.
 */
const { spawnSync } = require("child_process")
const fs = require("fs")
const path = require("path")

const ROOT = path.resolve(__dirname, "..")
const BUILD_DIR = path.join(ROOT, "build")
const DIST_DIR = path.join(ROOT, "dist")
// Optional local extended suite. It only runs when the directory is present.
const EXTENDED_SUITE_DIR = path.join(ROOT, "moodle-buddy-tests")

const IS_GITHUB_ACTIONS = process.env.GITHUB_ACTIONS === "true"

const results = []

function run(command, cwd = ROOT) {
  console.log(`$ ${command}`)
  const { status, error } = spawnSync(command, { cwd, stdio: "inherit", shell: true })
  if (error) {
    console.error(error.message)
    return false
  }
  return status === 0
}

/**
 * @param {string} name
 * @param {() => boolean} action Returns true if the step passed
 * @param {{ needs?: string[] }} options Names of steps that have to pass first
 */
function step(name, action, { needs = [] } = {}) {
  const blockedBy = needs.filter((need) => {
    const result = results.find((r) => r.name === need)
    return !result || result.status !== "passed"
  })
  if (blockedBy.length > 0) {
    results.push({ name, status: "skipped", note: `needs "${blockedBy.join('", "')}"` })
    return
  }

  console.log(IS_GITHUB_ACTIONS ? `::group::${name}` : `\n=== ${name} ===`)
  const start = Date.now()
  let passed = false
  try {
    passed = action()
  } catch (error) {
    console.error(error)
  }
  const seconds = ((Date.now() - start) / 1000).toFixed(1)
  if (IS_GITHUB_ACTIONS) {
    console.log("::endgroup::")
    if (!passed) console.log(`::error title=verify::${name} failed`)
  }
  results.push({ name, status: passed ? "passed" : "failed", note: `${seconds}s` })
}

function buildSteps(target, npmScript) {
  const distDir = path.join(DIST_DIR, target)
  const buildStep = `Production build (${target})`

  step(buildStep, () => {
    fs.rmSync(distDir, { recursive: true, force: true })
    if (!run(`npm run ${npmScript}`)) return false
    fs.cpSync(BUILD_DIR, distDir, { recursive: true })
    return true
  })
  step(`Build check (${target})`, () => run(`node scripts/check-build.js ${target} "${distDir}"`), {
    needs: [buildStep],
  })
  return buildStep
}

step("Type check", () => run("npm run lint"))
step("Formatting", () => run("npm run prettify"))
step("Unit tests", () => run("npm test"))

buildSteps("chrome", "build:chrome")
const firefoxBuild = buildSteps("firefox", "build:ff")

// web-ext lint is the Firefox add-on linter. It rejects the Chrome manifest by design
// (background.service_worker), so it only runs against the Firefox build.
step(
  "web-ext lint (firefox)",
  () => run(`npx --no-install web-ext lint --source-dir "${path.join(DIST_DIR, "firefox")}"`),
  { needs: [firefoxBuild] }
)

if (fs.existsSync(path.join(EXTENDED_SUITE_DIR, "package.json"))) {
  step("Extended suite", () => run("npm test", EXTENDED_SUITE_DIR))
} else {
  results.push({ name: "Extended suite", status: "skipped", note: "not present" })
}

const ICONS = { passed: "✅", failed: "❌", skipped: "⏭️" }
const failed = results.filter((r) => r.status === "failed")
const incomplete = results.filter((r) => r.status === "skipped" && r.note !== "not present")
const ok = failed.length === 0 && incomplete.length === 0

console.log("\n=== Verify summary ===")
for (const { name, status, note } of results) {
  console.log(`${ICONS[status]} ${status.padEnd(7)} ${name}${note ? ` (${note})` : ""}`)
}
console.log(ok ? "\nVERIFY PASSED" : `\nVERIFY FAILED: ${failed.map((r) => r.name).join(", ")}`)

if (process.env.GITHUB_STEP_SUMMARY) {
  const rows = results.map(
    ({ name, status, note }) => `| ${ICONS[status]} ${status} | ${name} | ${note ?? ""} |`
  )
  fs.appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    ["", "### Verify", "", "| Result | Step | Note |", "| --- | --- | --- |", ...rows, ""].join(
      "\n"
    )
  )
}

process.exit(ok ? 0 : 1)

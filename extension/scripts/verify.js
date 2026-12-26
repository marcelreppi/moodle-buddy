// @ts-check
/**
 * The change-safety gate: `npm run verify`.
 *
 * Runs every check a change has to pass before it is merged or released.
 * CI runs exactly this script, so "green locally" and "green in CI" mean the same thing.
 *
 * Every step runs even if another one failed, so one run reports everything that is broken.
 * The production builds are written to dist/chrome and dist/firefox.
 */
const fs = require("fs")
const path = require("path")

const report = require("./verify/report")
const { runCommand } = require("./verify/runCommand")
const { StepRunner } = require("./verify/StepRunner")
const { STEP_STATUS } = require("./verify/stepStatus")

const ROOT = path.resolve(__dirname, "..")
const DIST_DIR_NAME = "dist"
const WEB_EXT_CLI = path.join("node_modules", "web-ext", "bin", "web-ext.js")
const EXTENDED_SUITE_DIR = path.join(ROOT, "moodle-buddy-tests")
const EXTENDED_SUITE_STEP = "Extended suite"

const CHROME_BUILD = { target: "chrome", npmScript: "build:chrome" }
const FIREFOX_BUILD = { target: "firefox", npmScript: "build:ff" }

/** @type {import("./verify/stepStatus").StepStatus[]} */
const STATUSES_THAT_FAIL_VERIFY = [STEP_STATUS.FAILED, STEP_STATUS.BLOCKED]
const EXIT_CODE_PASSED = 0
const EXIT_CODE_FAILED = 1

const IS_GITHUB_ACTIONS = process.env.GITHUB_ACTIONS === "true"
const printStepOutput = IS_GITHUB_ACTIONS
  ? report.printStepOutputForGitHubActions
  : report.printStepOutputForTerminal

/** @typedef {import("./verify/stepStatus").StepResult} StepResult */

/** @param {string} command */
function runInRoot(command) {
  return runCommand(command, { cwd: ROOT })
}

/**
 * @param {StepRunner} runner
 * @param {{ target: string, npmScript: string }} build
 * @returns {Promise<StepResult>} The result of the build step
 */
function addBuildSteps(runner, { target, npmScript }) {
  const distDirOfTarget = path.join(DIST_DIR_NAME, target)
  const absoluteDistDir = path.join(ROOT, distDirOfTarget)

  const buildResult = runner.step(`Production build (${target})`, () => {
    fs.rmSync(absoluteDistDir, { recursive: true, force: true })
    return runCommand(`npm run ${npmScript}`, { cwd: ROOT, env: { MB_BUILD_DIR: distDirOfTarget } })
  })
  runner.step(
    `Build check (${target})`,
    () => runInRoot(`node scripts/check-build.js ${target} "${absoluteDistDir}"`),
    [buildResult]
  )
  return buildResult
}

/** @param {StepRunner} runner */
async function addExtendedSuiteStep(runner) {
  const isExtendedSuitePresent = fs.existsSync(path.join(EXTENDED_SUITE_DIR, "package.json"))
  if (!isExtendedSuitePresent) {
    runner.skipAsNotPresent(EXTENDED_SUITE_STEP)
    return
  }

  // The suite is heavy and lives outside of this repository, so nothing runs next to it.
  await runner.results()
  runner.step(EXTENDED_SUITE_STEP, () => runCommand("npm test", { cwd: EXTENDED_SUITE_DIR }))
}

async function verify() {
  const runner = new StepRunner(printStepOutput)

  // The unit tests use every core themselves and have timeouts, so nothing runs next to them.
  await runner.step("Unit tests", () => runInRoot("npm test"))

  runner.step("Type check", () => runInRoot("npm run lint"))
  runner.step("Formatting", () => runInRoot("npm run prettify"))
  addBuildSteps(runner, CHROME_BUILD)
  const firefoxBuildResult = addBuildSteps(runner, FIREFOX_BUILD)

  // web-ext lint is the Firefox add-on linter. It rejects the Chrome manifest by design
  // (background.service_worker), so it only runs against the Firefox build.
  const firefoxDistDir = path.join(ROOT, DIST_DIR_NAME, FIREFOX_BUILD.target)
  runner.step(
    "web-ext lint (firefox)",
    () =>
      runCommand(process.execPath, {
        cwd: ROOT,
        args: [WEB_EXT_CLI, "lint", "--source-dir", firefoxDistDir, "--verbose"],
      }),
    [firefoxBuildResult]
  )

  await addExtendedSuiteStep(runner)

  const results = await runner.results()
  const hasVerifyPassed = results.every(
    (result) => !STATUSES_THAT_FAIL_VERIFY.includes(result.status)
  )

  report.printSummary(results, hasVerifyPassed, !IS_GITHUB_ACTIONS)
  const gitHubStepSummaryFile = process.env.GITHUB_STEP_SUMMARY
  if (gitHubStepSummaryFile) {
    report.writeGitHubStepSummary(results, gitHubStepSummaryFile)
  }

  process.exitCode = hasVerifyPassed ? EXIT_CODE_PASSED : EXIT_CODE_FAILED
}

verify()

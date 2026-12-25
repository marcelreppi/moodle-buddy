// @ts-check
const fs = require("fs")

const { STEP_STATUS } = require("./stepStatus")

/** @typedef {import("./stepStatus").StepResult} StepResult */
/** @typedef {import("./stepStatus").StepStatus} StepStatus */

const LABEL_SKIPPED = "skipped"
/** @type {Record<StepStatus, { icon: string, label: string }>} */
const STATUS_DISPLAY = {
  [STEP_STATUS.PASSED]: { icon: "✅", label: "passed" },
  [STEP_STATUS.FAILED]: { icon: "❌", label: "failed" },
  [STEP_STATUS.BLOCKED]: { icon: "⏭️", label: LABEL_SKIPPED },
  [STEP_STATUS.NOT_PRESENT]: { icon: "⏭️", label: LABEL_SKIPPED },
}
const LABEL_WIDTH = 7

/**
 * @param {string} name
 * @param {boolean} passed
 * @param {string} output
 */
function printStepOutputForTerminal(name, passed, output) {
  console.log(`\n=== ${name} ===\n${output.trimEnd()}`)
}

/**
 * @param {string} name
 * @param {boolean} passed
 * @param {string} output
 */
function printStepOutputForGitHubActions(name, passed, output) {
  const lines = [`::group::${name}`, output.trimEnd(), "::endgroup::"]
  if (!passed) {
    lines.push(`::error title=verify::${name} failed`)
  }
  console.log(lines.join("\n"))
}

/**
 * @param {StepResult[]} results
 * @param {boolean} hasVerifyPassed
 */
function printSummary(results, hasVerifyPassed) {
  console.log("\n=== Verify summary ===")
  for (const { name, status, note } of results) {
    const { icon, label } = STATUS_DISPLAY[status]
    console.log(`${icon} ${label.padEnd(LABEL_WIDTH)} ${name} (${note})`)
  }

  if (hasVerifyPassed) {
    console.log("\nVERIFY PASSED")
    return
  }
  const failedStepNames = results
    .filter((result) => result.status === STEP_STATUS.FAILED)
    .map((result) => result.name)
  console.log(`\nVERIFY FAILED: ${failedStepNames.join(", ")}`)
}

/**
 * @param {StepResult[]} results
 * @param {string} summaryFile
 */
function writeGitHubStepSummary(results, summaryFile) {
  const rows = results.map(({ name, status, note }) => {
    const { icon, label } = STATUS_DISPLAY[status]
    return `| ${icon} ${label} | ${name} | ${note} |`
  })
  const table = ["| Result | Step | Note |", "| --- | --- | --- |", ...rows]
  fs.appendFileSync(summaryFile, ["", "### Verify", "", ...table, ""].join("\n"))
}

module.exports = {
  printStepOutputForTerminal,
  printStepOutputForGitHubActions,
  printSummary,
  writeGitHubStepSummary,
}

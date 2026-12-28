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
const INDENTATION = "   "

/** @param {string} text */
function indent(text) {
  return text.replace(/^/gm, INDENTATION)
}

/**
 * @param {string} name
 * @param {boolean} passed
 */
function printStepOutputForTerminal(name, passed) {
  console.log(`${passed ? "Passed" : "Failed"}: ${name}`)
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
 * @param {boolean} [includeFailures]
 */
function printSummary(results, hasVerifyPassed, includeFailures = true) {
  if (includeFailures) {
    for (const { name, failureOutput } of results) {
      if (failureOutput) console.log(`\n=== ${name} ===\n${failureOutput.trimEnd()}`)
    }
  }
  console.log("\n=== Verify summary ===")
  for (const { name, status, note, openWarnings = [] } of results) {
    const { icon, label } = STATUS_DISPLAY[status]
    console.log(`${icon} ${label.padEnd(LABEL_WIDTH)} ${name} (${note})`)
    for (const warning of openWarnings) {
      console.log(indent(`⚠️ ${warning}`))
    }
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
  const openWarnings = results.flatMap((result) => result.openWarnings ?? [])
  const warningSection =
    openWarnings.length > 0 ? ["", "#### Open warnings", "", "```text", ...openWarnings, "```"] : []
  const summary = ["", "### Verify", "", ...table, ...warningSection, ""]
  fs.appendFileSync(summaryFile, summary.join("\n"))
}

module.exports = {
  printStepOutputForTerminal,
  printStepOutputForGitHubActions,
  printSummary,
  writeGitHubStepSummary,
}

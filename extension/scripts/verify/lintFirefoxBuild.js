// @ts-check
const { execFile } = require("child_process")
const fs = require("fs")
const path = require("path")

const { classifyWarning, formatWarning, summarizeWarnings } = require("./lintWarnings")

const WEB_EXT_CLI = path.join(__dirname, "..", "..", "node_modules", "web-ext", "bin", "web-ext.js")
const MAX_OUTPUT_BYTES = 50 * 1024 * 1024

/** @typedef {import("./runCommand").CommandResult} CommandResult */
/** @typedef {import("./lintWarnings").LintMessage} LintMessage */

/**
 * @param {string} buildDir
 * @returns {Promise<CommandResult>}
 */
function lintFirefoxBuild(buildDir) {
  const args = [WEB_EXT_CLI, "lint", "--source-dir", buildDir, "--output", "json"]
  return new Promise((resolve) => {
    execFile(process.execPath, args, { maxBuffer: MAX_OUTPUT_BYTES }, (error, stdout, stderr) => {
      /** @type {{ errors: LintMessage[], warnings: LintMessage[] }} */
      let report
      try {
        report = JSON.parse(stdout)
      } catch {
        const output = [stdout, stderr, error?.message].filter(Boolean).join("\n")
        resolve({ passed: false, output: `web-ext lint did not return a report.\n${output}` })
        return
      }

      const readBuildFile = (/** @type {string} */ file) =>
        fs.readFileSync(path.join(buildDir, file), "utf8")
      const warnings = report.warnings.map((warning) => classifyWarning(warning, readBuildFile))
      const errorLines = report.errors.map(
        ({ code, message, file, line }) =>
          `ERROR: ${code} ${file ?? ""}:${line ?? ""}\n  ${message}`
      )
      const openWarnings = warnings.filter((warning) => !warning.known).map(formatWarning)
      const summary = summarizeWarnings(warnings)
      const lines = [...errorLines, ...warnings.map(formatWarning), summary]
      if (error) lines.push(stderr.trim(), error.message)

      const passed = !error && report.errors.length === 0
      resolve({ passed, output: lines.filter(Boolean).join("\n"), note: summary, openWarnings })
    })
  })
}

module.exports = { lintFirefoxBuild }

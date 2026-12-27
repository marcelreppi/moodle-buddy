// @ts-check
const { spawn } = require("child_process")

const { findCommandWarnings } = require("./commandWarnings")

const OUTPUT_ENCODING = "utf8"
const EXIT_CODE_SUCCESS = 0

/**
 * @typedef {{ passed: boolean, output: string, note?: string, openWarnings?: string[] }} CommandResult
 * The open warnings are shown in the summary even when the command passed
 */

/**
 * @param {string} command
 * @param {{ cwd: string, args?: string[], env?: Record<string, string> }} options
 * @returns {Promise<CommandResult>} The output is stdout and stderr in the order they were written
 */
function runCommand(command, { cwd, args, env = {} }) {
  return new Promise((resolve) => {
    const invocation = [command, ...(args ?? [])].join(" ")
    let output = ""
    const collectOutput = (/** @type {string} */ chunk) => {
      output += chunk
    }

    const child = spawn(command, args ?? [], {
      cwd,
      env: { ...process.env, ...env },
      shell: args === undefined,
      stdio: ["ignore", "pipe", "pipe"],
    })
    child.stdout.setEncoding(OUTPUT_ENCODING).on("data", collectOutput)
    child.stderr.setEncoding(OUTPUT_ENCODING).on("data", collectOutput)
    child.on("error", (error) => {
      resolve({ passed: false, output: `$ ${invocation}\n${output}${error.message}\n` })
    })
    child.on("close", (exitCode, signal) => {
      const passed = exitCode === EXIT_CODE_SUCCESS
      const lines = [`$ ${invocation}`, output.trimEnd()]
      if (!passed) {
        if (!output.trim()) lines.push("No output on stdout or stderr.")
        const reason = signal ? `signal ${signal}` : `exit code ${exitCode}`
        lines.push(
          `Command failed with ${reason} (Node ${process.version}, ${process.platform} ${process.arch}).`
        )
      }
      resolve({ passed, output: lines.join("\n"), openWarnings: findCommandWarnings(output) })
    })
  })
}

module.exports = { runCommand }

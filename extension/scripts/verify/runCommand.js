// @ts-check
const { spawn } = require("child_process")

const OUTPUT_ENCODING = "utf8"
const EXIT_CODE_SUCCESS = 0

/** @typedef {{ passed: boolean, output: string }} CommandResult */

/**
 * @param {string} command
 * @param {{ cwd: string, env?: Record<string, string> }} options
 * @returns {Promise<CommandResult>} The output is stdout and stderr in the order they were written
 */
function runCommand(command, { cwd, env = {} }) {
  return new Promise((resolve) => {
    let output = `$ ${command}\n`
    const collectOutput = (/** @type {string} */ chunk) => {
      output += chunk
    }

    const child = spawn(command, {
      cwd,
      env: { ...process.env, ...env },
      shell: true,
      stdio: ["ignore", "pipe", "pipe"],
    })
    child.stdout.setEncoding(OUTPUT_ENCODING).on("data", collectOutput)
    child.stderr.setEncoding(OUTPUT_ENCODING).on("data", collectOutput)
    child.on("error", (error) => {
      resolve({ passed: false, output: `${output}${error.message}\n` })
    })
    child.on("close", (exitCode) => {
      resolve({ passed: exitCode === EXIT_CODE_SUCCESS, output })
    })
  })
}

module.exports = { runCommand }

// @ts-check
const { STEP_STATUS } = require("./stepStatus")

const MILLISECONDS_PER_SECOND = 1000
const NOTE_NOT_PRESENT = "not present"

/** @typedef {import("./stepStatus").StepResult} StepResult */
/** @typedef {import("./runCommand").CommandResult} CommandResult */
/** @typedef {(name: string, passed: boolean, output: string) => void} StepOutputPrinter */

/** Runs steps side by side and keeps their results in the order the steps were added. */
class StepRunner {
  /** @type {Promise<StepResult>[]} */
  #results = []
  /** @type {StepOutputPrinter} */
  #printStepOutput

  /** @param {StepOutputPrinter} printStepOutput Called once per step, when the step is done */
  constructor(printStepOutput) {
    this.#printStepOutput = printStepOutput
  }

  /**
   * @param {string} name
   * @param {() => Promise<CommandResult>} action
   * @param {Promise<StepResult>[]} needs Steps that have to pass before this one starts
   * @returns {Promise<StepResult>}
   */
  step(name, action, needs = []) {
    const result = this.#runStep(name, action, needs)
    this.#results.push(result)
    return result
  }

  /** @param {string} name */
  skipAsNotPresent(name) {
    const result = { name, status: STEP_STATUS.NOT_PRESENT, note: NOTE_NOT_PRESENT }
    this.#results.push(Promise.resolve(result))
  }

  /** @returns {Promise<StepResult[]>} The results of all steps added so far */
  results() {
    return Promise.all(this.#results)
  }

  /**
   * @param {string} name
   * @param {() => Promise<CommandResult>} action
   * @param {Promise<StepResult>[]} needs
   * @returns {Promise<StepResult>}
   */
  async #runStep(name, action, needs) {
    const neededResults = await Promise.all(needs)
    const blockingStepNames = neededResults
      .filter((needed) => needed.status !== STEP_STATUS.PASSED)
      .map((needed) => needed.name)
    if (blockingStepNames.length > 0) {
      return {
        name,
        status: STEP_STATUS.BLOCKED,
        note: `needs "${blockingStepNames.join('", "')}"`,
      }
    }

    const startedAt = Date.now()
    const result = await action().catch((error) => ({
      passed: false,
      output: String(error.stack),
      note: undefined,
      openWarnings: undefined,
    }))
    const { passed, output, openWarnings } = result
    const seconds = ((Date.now() - startedAt) / MILLISECONDS_PER_SECOND).toFixed(1)

    this.#printStepOutput(name, passed, output)
    const note = result.note ? `${seconds}s, ${result.note}` : `${seconds}s`
    if (passed) return { name, status: STEP_STATUS.PASSED, note, openWarnings }
    return { name, status: STEP_STATUS.FAILED, note, openWarnings, failureOutput: output }
  }
}

module.exports = { StepRunner }

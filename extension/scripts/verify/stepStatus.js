// @ts-check

const STEP_STATUS = /** @type {const} */ ({
  PASSED: "PASSED",
  FAILED: "FAILED",
  BLOCKED: "BLOCKED",
  NOT_PRESENT: "NOT_PRESENT",
})

/** @typedef {keyof typeof STEP_STATUS} StepStatus */
/** @typedef {{ name: string, status: StepStatus, note: string, failureOutput?: string, openWarnings?: string[] }} StepResult */

module.exports = { STEP_STATUS }

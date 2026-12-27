// @ts-check

const LINT_CODE = /** @type {const} */ ({
  UNSAFE_VAR_ASSIGNMENT: "UNSAFE_VAR_ASSIGNMENT",
})

/** @typedef {{ code: string, packageName: string, reason: string }} KnownLintWarning */

/**
 * Warnings of web-ext lint about code of dependencies, which cannot be fixed in this repository.
 * @type {KnownLintWarning[]}
 */
const KNOWN_LINT_WARNINGS = [
  {
    code: LINT_CODE.UNSAFE_VAR_ASSIGNMENT,
    packageName: "@vue/runtime-dom",
    reason: "Vue inserts the static HTML of compiled templates with innerHTML",
  },
  {
    code: LINT_CODE.UNSAFE_VAR_ASSIGNMENT,
    packageName: "linkedom",
    reason: "linkedom implements innerHTML and outerHTML for the background script",
  },
]

module.exports = { KNOWN_LINT_WARNINGS }

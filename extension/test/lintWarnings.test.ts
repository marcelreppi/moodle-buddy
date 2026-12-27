import { expect, it } from "vitest"
import { classifyWarning, formatWarning, summarizeWarnings } from "../scripts/verify/lintWarnings"

const BUNDLE_FILE = "background.js"
const BUNDLE = [
  ";// ./node_modules/linkedom/esm/shared/utils.js",
  "elem.innerHTML = html",
  ";// ./src/models/CoursePage.ts",
  "wrapper.innerHTML = content",
  "/***/ 9353:",
  "element.innerHTML = text",
].join("\n")

function classify(line: number, code = "UNSAFE_VAR_ASSIGNMENT") {
  const warning = { code, message: "Unsafe assignment to innerHTML", file: BUNDLE_FILE, line }
  return classifyWarning(warning, () => BUNDLE)
}

it("marks a listed warning of a dependency as known and names the dependency", () => {
  const output = formatWarning(classify(2))

  expect(output).toContain("KNOWN, external dependency linkedom")
  expect(output).toContain("node_modules/linkedom/esm/shared/utils.js")
})

it("keeps other warnings open", () => {
  const ownCode = classify(4)
  const unknownSource = classify(6)
  const otherWarningOfDependency = classify(2, "DANGEROUS_EVAL")

  expect(formatWarning(ownCode)).toContain("OPEN: UNSAFE_VAR_ASSIGNMENT background.js:4")
  expect(unknownSource.known).toBeUndefined()
  expect(otherWarningOfDependency.known).toBeUndefined()
})

it("keeps a warning without a line open", () => {
  const warning = { code: "MISSING_KEY", message: "A key is missing", file: "manifest.json" }

  expect(formatWarning(classifyWarning(warning, () => ""))).toContain("OPEN: MISSING_KEY")
})

it("counts open and known warnings separately", () => {
  expect(summarizeWarnings([classify(2), classify(4)])).toBe(
    "warnings: 1 open, 1 known from linkedom"
  )
  expect(summarizeWarnings([])).toBe("warnings: none")
})

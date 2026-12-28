import { expect, it, vi } from "vitest"
import { findCommandWarnings } from "../scripts/verify/commandWarnings"
import { StepRunner } from "../scripts/verify/StepRunner"
import { printStepOutputForTerminal, printSummary } from "../scripts/verify/report"

it("keeps Firefox errors visible after a noisy passing suite", async () => {
  const consoleOutput = vi.spyOn(console, "log").mockImplementation(() => {})
  try {
    const runner = new StepRunner(printStepOutputForTerminal)
    await runner.step("web-ext lint (firefox)", async () => ({
      passed: false,
      output: "Invalid Firefox manifest",
    }))
    await runner.step("Extended suite", async () => ({
      passed: true,
      output: "HTMLDocument from a fixture",
    }))
    printSummary(await runner.results(), false)
    const output = consoleOutput.mock.calls.flat().join("\n")
    expect(output).not.toContain("HTMLDocument")
    expect(output).toContain("Invalid Firefox manifest")
    expect(output.indexOf("Invalid Firefox manifest")).toBeGreaterThan(
      output.indexOf("Extended suite")
    )
    expect(output).toContain("VERIFY FAILED: web-ext lint (firefox)")
  } finally {
    consoleOutput.mockRestore()
  }
})

it("shows the open warnings of a passing step in the summary", async () => {
  const consoleOutput = vi.spyOn(console, "log").mockImplementation(() => {})
  try {
    const runner = new StepRunner(printStepOutputForTerminal)
    await runner.step("web-ext lint (firefox)", async () => ({
      passed: true,
      output: "KNOWN: a warning of a dependency",
      openWarnings: ["OPEN: MISSING_KEY manifest.json\n  A key is missing"],
    }))
    printSummary(await runner.results(), true)
    const output = consoleOutput.mock.calls.flat().join("\n")

    expect(output).toContain("OPEN: MISSING_KEY manifest.json\n     A key is missing")
    expect(output).not.toContain("KNOWN: a warning of a dependency")
    expect(output).toContain("VERIFY PASSED")
  } finally {
    consoleOutput.mockRestore()
  }
})

it("finds the warnings in the output of webpack, Vite, Node and npm", () => {
  const output = [
    "asset background.js 981 KiB",
    "\u001b[33mWARNING\u001b[39m in ./src/popup/main.ts 3:4",
    "export 'missing' was not found",
    "",
    "(!) Your Vite config uses unsupported features",
    "(node:42) DeprecationWarning: old API",
    "npm warn deprecated package",
  ].join("\n")

  expect(findCommandWarnings(output)).toEqual([
    "OPEN: WARNING in ./src/popup/main.ts 3:4\n  export 'missing' was not found",
    "OPEN: (!) Your Vite config uses unsupported features",
    "OPEN: (node:42) DeprecationWarning: old API",
    "OPEN: npm warn deprecated package",
  ])
  expect(findCommandWarnings("webpack compiled successfully")).toEqual([])
})

import { expect, it, vi } from "vitest"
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

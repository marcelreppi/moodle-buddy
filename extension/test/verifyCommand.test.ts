import { expect, it } from "vitest"
import { runCommand } from "../scripts/verify/runCommand"

const cwd = process.cwd()

it("reports the status of a command that fails silently", async () => {
  const result = await runCommand("exit 7", { cwd })
  expect(result.passed).toBe(false)
  expect(result.output).toContain("exit code 7")
  expect(result.output).toContain("No output on stdout or stderr")
})

it("keeps the original error alongside the exit code", async () => {
  const result = await runCommand(process.execPath, {
    cwd,
    args: ["-e", "console.error('lint diagnostic'); process.exitCode = 2"],
  })
  expect(result.passed).toBe(false)
  expect(result.output).toContain("\nlint diagnostic\n")
  expect(result.output).toContain("exit code 2")
  expect(result.output).not.toContain("No output")
})

it.skipIf(process.platform === "win32")("identifies a child killed by a signal", async () => {
  const result = await runCommand(process.execPath, {
    cwd,
    args: ["-e", "process.kill(process.pid, 'SIGTERM')"],
  })
  expect(result.passed).toBe(false)
  expect(result.output).toContain("signal SIGTERM")
})

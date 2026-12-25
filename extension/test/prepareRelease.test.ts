import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it, onTestFinished } from "vitest"
import { prepareRelease, releaseType } from "../scripts/release/prepare"

const current = "1.5.3"
const target = "1.6.0"
const draft = "release-notes/unreleased.md"
const notes = "## Fixed\n\n- A **fix** for [downloads](https://example.org) and `code`.\n"

function repository(body = notes) {
  const root = mkdtempSync(join(tmpdir(), "prepare-release-"))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim()
  const read = (file: string) => readFileSync(join(root, file), "utf8")
  const pkg = { name: "test-extension", version: current }
  mkdirSync(join(root, "release-notes"))
  writeFileSync(join(root, draft), `# Unreleased\n\n${body}`)
  writeFileSync(join(root, "package.json"), JSON.stringify(pkg))
  writeFileSync(
    join(root, "package-lock.json"),
    JSON.stringify({ ...pkg, lockfileVersion: 3, packages: { "": pkg } })
  )
  git("init", "--quiet")
  git("config", "user.name", "Release Test")
  git("config", "user.email", "test@example.invalid")
  git("config", "commit.gpgsign", "false")
  git("add", ".")
  git("commit", "-m", "Initial")
  return { root, git, read }
}

it.each([
  ["1.5.4", "patch"],
  [target, "minor"],
  ["2.0.0", "major"],
])("classifies %s as %s", (version, type) => {
  expect(releaseType(current, version)).toBe(type)
})

it.each([current, "1.5.2", "minor", "v2.0.0", "1.6.0-beta", "1.6.65536"])(
  "rejects %s",
  (version) => {
    expect(() => releaseType(current, version)).toThrow()
  }
)

it("commits both version files and promotes the Markdown without tagging", () => {
  const { root, git, read } = repository()
  prepareRelease(root, target)
  expect(JSON.parse(read("package.json")).version).toBe(target)
  const lock = JSON.parse(read("package-lock.json"))
  expect(lock.version).toBe(target)
  expect(lock.packages[""].version).toBe(target)
  expect(read(`release-notes/v${target}.md`)).toBe(notes)
  expect(read(draft)).toBe("# Unreleased\n")
  expect(git("status", "--porcelain")).toBe("")
  expect(git("tag")).toBe("")
  expect(git("log", "-1", "--format=%s")).toBe("Prepare minor release v1.6.0")
})

it("leaves files intact when there are only section headings", () => {
  const { root, git } = repository("## Fixed\n")
  expect(() => prepareRelease(root, target)).toThrow(/No release notes/)
  expect(git("status", "--porcelain")).toBe("")
})

it("restores the draft and versions when the commit fails", () => {
  const { root, git } = repository()
  const hooks = join(root, ".git", "hooks")
  git("config", "core.hooksPath", hooks)
  writeFileSync(join(hooks, "pre-commit"), "#!/bin/sh\nexit 1\n", { mode: 0o755 })
  expect(() => prepareRelease(root, target)).toThrow()
  expect(git("status", "--porcelain")).toBe("")
})

import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, dirname } from "node:path"
import { expect, it, onTestFinished } from "vitest"
import { dryRunCheckout } from "../scripts/release/checkout"
import { prepareRelease, releaseType } from "../scripts/release/prepare"

const current = "1.5.3"
const target = "1.6.0"
const draft = "release-notes/unreleased.md"
const notes = "## Fixed\n\n- A **fix** for [downloads](https://example.org) and `code`.\n"

function repository(body = notes) {
  const directory = mkdtempSync(join(tmpdir(), "prepare-release-"))
  const root = join(directory, "extension")
  mkdirSync(root)
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }))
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
  git("init", "--quiet", directory)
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
  const hooks = join(dirname(root), ".git", "hooks")
  git("config", "core.hooksPath", hooks)
  writeFileSync(join(hooks, "pre-commit"), "#!/bin/sh\nexit 1\n", { mode: 0o755 })
  expect(() => prepareRelease(root, target)).toThrow()
  expect(git("status", "--porcelain")).toBe("")
})

it("previews pending edits without touching the original files, index or commits", () => {
  const { root, git, read } = repository()
  const directory = mkdtempSync(join(tmpdir(), "release-preview-"))
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }))
  const pending = `# Unreleased\n\n${notes}- One more fix.\n`
  writeFileSync(join(root, draft), pending)
  git("add", draft)
  writeFileSync(join(root, ".gitignore"), ".env.release\n")
  writeFileSync(join(root, ".env.release"), "GH_TOKEN=private")
  const status = git("status", "--porcelain")
  const head = git("rev-parse", "HEAD")
  const preview = dryRunCheckout(root, directory)
  prepareRelease(preview, target)
  expect(readFileSync(join(preview, `release-notes/v${target}.md`), "utf8")).toBe(
    `${notes}- One more fix.\n`
  )
  expect(() => readFileSync(join(preview, ".env.release"))).toThrow(/ENOENT/)
  expect(read(draft)).toBe(pending)
  expect(JSON.parse(read("package.json")).version).toBe(current)
  expect(git("status", "--porcelain")).toBe(status)
  expect(git("rev-parse", "HEAD")).toBe(head)
})

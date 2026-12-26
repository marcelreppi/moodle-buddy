import { expect, it } from "vitest"
import { checkReleasePR, REPOSITORY } from "../scripts/release/pull-request"

const version = "1.60.0"
const previous = "1.59.0"
const commit = "merged-commit"
const repo = { full_name: REPOSITORY }
const merged = {
  merged_at: "2026-01-01",
  merge_commit_sha: commit,
  base: { ref: "main", repo },
  head: { ref: `release/v${version}`, repo },
}

it("requires a matching merged release PR and an increased version", () => {
  expect(() => checkReleasePR([merged], commit, version, previous)).not.toThrow()
  expect(() => checkReleasePR([merged], commit, version, version)).toThrow(/newer/)
  expect(() => checkReleasePR([merged], commit, version, "2.0.0")).toThrow(/newer/)
  expect(() => checkReleasePR([], commit, version, previous)).toThrow(/merged/)
})

it.each([
  { merged_at: null },
  { merge_commit_sha: "other-commit" },
  { base: { ...merged.base, ref: "dev" } },
  { head: { ...merged.head, ref: "release/v1.61.0" } },
  { head: { ...merged.head, repo: { full_name: "fork/moodle-buddy" } } },
  { head: { ...merged.head, repo: null } },
])("rejects mismatched release metadata %j", (change) => {
  expect(() => checkReleasePR([{ ...merged, ...change }], commit, version, previous)).toThrow(
    /merged/
  )
})

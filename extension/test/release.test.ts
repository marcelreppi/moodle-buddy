import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { extensionEnvironment, releaseCredentials } from "../scripts/release/environment"
import { describe, expect, it, onTestFinished } from "vitest"
import { releasePlan } from "../scripts/release/plan"

const version = "1.60.0"
const workflow = {
  GITHUB_ACTIONS: "true",
  RELEASE_VERSION: version,
  PUBLISH_CHROME: "true",
  PUBLISH_FIREFOX: "true",
  ROLLOUT: "25",
}

describe("extension release", () => {
  it("only checks and builds by default, even with both stores selected", () => {
    expect(releasePlan([version, "--chrome", "--firefox"], {}).steps).toEqual([
      "preflight",
      "build",
    ])
    expect(releasePlan([version, "--publish"], {}).steps).toEqual([
      "preflight",
      "build",
      "github",
      "chrome",
      "firefox",
    ])
  })

  it("checks both stores in a dry run unless one is selected", () => {
    expect(releasePlan([version], {})).toMatchObject({ chrome: true, firefox: true })
    const chromeOnly = releasePlan([version, "--chrome"], {})
    expect(chromeOnly.chrome).toBe(true)
    expect(chromeOnly.firefox).toBeFalsy()
    const firefoxOnly = releasePlan([version, "--firefox"], {})
    expect(firefoxOnly.chrome).toBeFalsy()
    expect(firefoxOnly.firefox).toBe(true)
  })

  it("skips the store check only in a dry run without store flags", () => {
    const skipped = releasePlan([version, "--skip-store-check"], {})
    expect(skipped.chrome).toBeFalsy()
    expect(skipped.firefox).toBeFalsy()
    expect(skipped.steps).toEqual(["preflight", "build"])
    for (const flag of ["--prepare", "--publish", "--chrome", "--firefox"]) {
      expect(() => releasePlan([version, "--skip-store-check", flag], {})).toThrow(
        /skip-store-check/
      )
    }
  })

  it("only creates a PR with an explicit prepare flag", () => {
    expect(releasePlan([version], {}).steps).toEqual(["preflight", "build"])
    expect(releasePlan([version, "--prepare"], {}).steps).toEqual(["prepare"])
    expect(() => releasePlan([version, "--prepare", "--publish"], {})).toThrow(/prepare/)
  })

  it("publishes both stores on merge and accepts a single explicit store for recovery", () => {
    const merged = { GITHUB_ACTIONS: "true", RELEASE_BRANCH: "release/v1.60.0", DRY_RUN: "false" }
    for (const stage of ["chrome", "firefox"]) {
      expect(releasePlan([], { ...merged, RELEASE_STAGE: stage })).toMatchObject({
        version,
        publish: true,
        chrome: true,
        firefox: true,
        steps: [stage],
      })
    }
    expect(releasePlan([version, "--publish", "--firefox"], {}).steps).toEqual([
      "preflight",
      "build",
      "github",
      "firefox",
    ])
  })

  it("runs the same steps and rollout locally and across Actions jobs", () => {
    const local = releasePlan(
      [version, "--publish", "--chrome", "--firefox", "--rollout", "25"],
      {}
    )
    expect(local.steps).toEqual(["preflight", "build", "github", "chrome", "firefox"])
    for (const stage of local.steps) {
      const job = releasePlan([], { ...workflow, DRY_RUN: "false", RELEASE_STAGE: stage })
      expect(job).toEqual({ ...local, stage, steps: [stage] })
    }
  })

  it.each(["github", "chrome", "firefox"])("blocks %s during a workflow dry run", (stage) => {
    expect(() => releasePlan([], { ...workflow, DRY_RUN: "true", RELEASE_STAGE: stage })).toThrow()
  })

  it.each([
    ["--firefox", "--rollout", "20"],
    ["--skip-store-check", "--rollout", "20"],
    ["--chrome", "--rollout", "101"],
    ["--chrome", "--rollout", "0"],
  ])("rejects invalid rollout options %s %s", (...args) => {
    expect(() => releasePlan([version, ...args], {})).toThrow(/Rollout/)
  })
})

describe("release configuration", () => {
  function fixture() {
    const root = mkdtempSync(join(tmpdir(), "release-test-"))
    onTestFinished(() => rmSync(root, { recursive: true, force: true }))
    writeFileSync(join(root, ".env.example"), "FIRST=\nSECOND=")
    return root
  }

  it("uses only declared settings and keeps release credentials separate", () => {
    const root = fixture()
    writeFileSync(join(root, ".env"), "FIRST=one\nSECOND=two\nGH_TOKEN=wrong")
    writeFileSync(join(root, ".env.release"), "FIRST=wrong\nAMO_JWT_SECRET=local")
    expect(extensionEnvironment(root, { SECOND: "override" })).toEqual({
      names: ["FIRST", "SECOND"],
      contents: 'FIRST="one"\nSECOND="override"\n',
    })
    expect(releaseCredentials(root, {})).toEqual({ FIRST: "wrong", AMO_JWT_SECRET: "local" })
    expect(releaseCredentials(root, { AMO_JWT_SECRET: "exported" }).AMO_JWT_SECRET).toBe("exported")
  })

  it("requires each declared setting in Actions even when local files exist", () => {
    const root = fixture()
    writeFileSync(join(root, ".env"), "FIRST=local\nSECOND=local")
    const env = { GITHUB_ACTIONS: "true", EXTENSION_FIRST: "one" }
    expect(() => extensionEnvironment(root, env)).toThrow(/EXTENSION_SECOND/)
    expect(extensionEnvironment(root, { ...env, EXTENSION_SECOND: "two" }).contents).toBe(
      'FIRST="one"\nSECOND="two"\n'
    )
  })

  it.each(["", "# comment", "FIRST=one\nSECOND=  ", "FIRST=one"])(
    "rejects incomplete settings %j",
    (contents) => {
      const root = fixture()
      writeFileSync(join(root, ".env"), contents)
      expect(() => extensionEnvironment(root, {})).toThrow(/Missing extension setting/)
    }
  )

  it("rejects injected lines without printing values", () => {
    expect(() => extensionEnvironment(fixture(), { FIRST: "one\nSECRET=value" })).toThrow(
      /^Invalid extension setting FIRST$/
    )
  })
})

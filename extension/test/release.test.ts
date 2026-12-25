import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { releaseEnvironment } from "../scripts/release/environment"
import { describe, expect, it } from "vitest"
import { publicEnv, releasePlan } from "../scripts/release/plan"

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
    expect(releasePlan([version, "--publish"], {}).steps).toEqual(["preflight", "build", "github"])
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
    ["--rollout", "20"],
    ["--chrome", "--rollout", "101"],
    ["--chrome", "--rollout", "0"],
  ])("rejects invalid rollout options %s %s", (...args) => {
    expect(() => releasePlan([version, ...args], {})).toThrow(/Rollout/)
  })

  it("only writes the public endpoint to the build configuration", () => {
    expect(publicEnv("https://example.org")).toBe('API_URL="https://example.org"\n')
    expect(() => publicEnv("https://example.org\nSECRET=value")).toThrow()
  })
})

describe("release configuration", () => {
  it("isolates extension settings from credentials and respects exported overrides", ({
    onTestFinished,
  }) => {
    const root = mkdtempSync(join(tmpdir(), "release-test-"))
    onTestFinished(() => rmSync(root, { recursive: true, force: true }))
    writeFileSync(join(root, ".env"), "API_URL=https://example.org\nGH_TOKEN=wrong")
    expect(releaseEnvironment(root, {}).credentials.GH_TOKEN).toBeUndefined()
    writeFileSync(join(root, ".env.release"), "API_URL=wrong\nAMO_JWT_SECRET=local")
    const local = releaseEnvironment(root, {})
    expect(local.apiUrl).toBe("https://example.org")
    expect(local.credentials.AMO_JWT_SECRET).toBe("local")
    const exported = releaseEnvironment(root, { AMO_JWT_SECRET: "exported" })
    expect(exported.credentials.AMO_JWT_SECRET).toBe("exported")
    const actions = releaseEnvironment(root, {
      GITHUB_ACTIONS: "true",
      EXTENSION_API_URL: "https://ci.example.org",
    })
    expect(actions.apiUrl).toBe("https://ci.example.org")
    expect(actions.credentials.AMO_JWT_SECRET).toBeUndefined()
  })
})

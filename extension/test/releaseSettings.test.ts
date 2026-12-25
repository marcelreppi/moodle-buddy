import { readFileSync } from "node:fs"
import { parseEnv } from "node:util"
import { expect, it } from "vitest"
import { parse } from "yaml"

type Step = { env?: Record<string, string> }
type Workflow = { jobs: Record<string, { steps: Step[] }> }

function workflowSteps(file: string, job: string) {
  const workflow: Workflow = parse(readFileSync(`../.github/workflows/${file}.yml`, "utf8"))
  return workflow.jobs[job].steps
}

const settings = Object.keys(parseEnv(readFileSync(".env.example", "utf8")))
const testValues = parseEnv(readFileSync(".env.e2e", "utf8"))
const preview = workflowSteps("ci", "extension").find((step) => step.env?.RELEASE_BRANCH)

it("declares the public extension settings in .env.example", () => {
  expect(settings.length).toBeGreaterThan(0)
})

for (const name of settings) {
  const key = `EXTENSION_${name}`

  it(`uses the .env.e2e test value for ${key} in the release PR preview`, () => {
    expect(testValues[name]?.trim()).toBeTruthy()
    expect(preview?.env?.[key]).toBe(testValues[name])
  })

  it.each(["preflight", "build"])(`maps the ${key} GitHub secret in release %s`, (stage) => {
    const step = workflowSteps("release", stage).find((step) => step.env?.RELEASE_STAGE === stage)
    expect(step?.env?.[key]).toBe(`\${{ secrets.${key} }}`)
  })
}

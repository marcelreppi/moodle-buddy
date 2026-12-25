const { parseArgs } = require("node:util")

function options(args, env) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      publish: { type: "boolean" },
      chrome: { type: "boolean" },
      firefox: { type: "boolean" },
      rollout: { type: "string" },
    },
  })
  if (env.GITHUB_ACTIONS === "true" && env.RELEASE_STAGE) {
    return {
      stage: env.RELEASE_STAGE,
      version: env.RELEASE_VERSION,
      publish: env.DRY_RUN === "false",
      chrome: env.PUBLISH_CHROME === "true",
      firefox: env.PUBLISH_FIREFOX === "true",
      rollout: env.ROLLOUT,
    }
  }
  if (positionals.length !== 1) {
    throw new Error(
      "Usage: npm run release -- X.Y.Z [--publish] [--chrome] [--rollout N] [--firefox]"
    )
  }
  return { ...values, version: positionals[0] }
}

function releasePlan(args, env) {
  const config = options(args, env)
  const { version, chrome, firefox, publish, rollout, stage } = config
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Expected version X.Y.Z")
  if (rollout && (!chrome || !/^([1-9]\d?|100)$/.test(rollout))) {
    throw new Error("Rollout requires Chrome and a whole number from 1 to 100")
  }

  const steps = ["preflight", "build"]
  if (publish) {
    steps.push("github")
    if (chrome) steps.push("chrome")
    if (firefox) steps.push("firefox")
  }
  if (stage && !steps.includes(stage)) throw new Error(`Unexpected release stage: ${stage}`)
  return { ...config, steps: stage ? [stage] : steps }
}

function publicEnv(apiUrl) {
  if (apiUrl && /[\r\n"]/.test(apiUrl)) throw new Error("Invalid API_URL")
  return apiUrl ? `API_URL="${apiUrl}"\n` : ""
}

module.exports = { releasePlan, publicEnv }

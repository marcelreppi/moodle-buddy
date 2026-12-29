const { parseArgs } = require("node:util")

function options(args, env) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      prepare: { type: "boolean" },
      publish: { type: "boolean" },
      chrome: { type: "boolean" },
      firefox: { type: "boolean" },
      rollout: { type: "string" },
      "skip-store-check": { type: "boolean" },
    },
  })
  if (env.GITHUB_ACTIONS === "true" && env.RELEASE_STAGE) {
    return {
      stage: env.RELEASE_STAGE,
      version: env.RELEASE_BRANCH
        ? env.RELEASE_BRANCH.replace(/^release\/v/, "")
        : env.RELEASE_VERSION,
      publish: env.DRY_RUN === "false",
      chrome: env.PUBLISH_CHROME === "true",
      firefox: env.PUBLISH_FIREFOX === "true",
      rollout: env.ROLLOUT,
    }
  }
  if (positionals.length !== 1) {
    throw new Error(
      "Usage: npm run release -- X.Y.Z [--prepare | --publish] [--chrome] [--rollout N] [--firefox] [--skip-store-check]"
    )
  }
  return { ...values, version: positionals[0] }
}

function releasePlan(args, env) {
  const config = options(args, env)
  const { version, prepare, publish, rollout, stage } = config
  if (prepare && (publish || config.chrome || config.firefox || rollout)) {
    throw new Error("--prepare cannot be combined with publishing or store flags")
  }
  const skipStoreCheck = config["skip-store-check"]
  const hasSelectedStore = config.chrome || config.firefox
  if (skipStoreCheck && (prepare || publish || hasSelectedStore)) {
    throw new Error("--skip-store-check only works for a dry run without store flags")
  }
  const bothStores = !hasSelectedStore && !skipStoreCheck
  const chrome = bothStores || config.chrome
  const firefox = bothStores || config.firefox
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Expected version X.Y.Z")
  if (rollout && (!chrome || !/^([1-9]\d?|100)$/.test(rollout))) {
    throw new Error("Rollout requires Chrome and a whole number from 1 to 100")
  }

  if (prepare) return { ...config, steps: ["prepare"] }
  const steps = ["preflight", "build"]
  if (publish) {
    steps.push("github")
    if (chrome) steps.push("chrome")
    if (firefox) steps.push("firefox")
  }
  if (stage && !steps.includes(stage)) throw new Error(`Unexpected release stage: ${stage}`)
  return { ...config, chrome, firefox, steps: stage ? [stage] : steps }
}

module.exports = { releasePlan }

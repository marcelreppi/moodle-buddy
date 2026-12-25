const fs = require("node:fs")
const path = require("node:path")
const { parseEnv } = require("node:util")

function readEnvFile(file) {
  return fs.existsSync(file) ? parseEnv(fs.readFileSync(file, "utf8")) : {}
}

function releaseEnvironment(root, env) {
  if (env.GITHUB_ACTIONS === "true") {
    return { apiUrl: env.EXTENSION_API_URL, credentials: env }
  }

  const extension = readEnvFile(path.join(root, ".env"))
  const release = readEnvFile(path.join(root, ".env.release"))
  return {
    apiUrl: env.API_URL ?? extension.API_URL,
    credentials: { ...release, ...env },
  }
}

module.exports = { releaseEnvironment }

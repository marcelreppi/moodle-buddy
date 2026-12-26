const fs = require("node:fs")
const path = require("node:path")
const { parseEnv } = require("node:util")

function readEnvFile(file) {
  return fs.existsSync(file) ? parseEnv(fs.readFileSync(file, "utf8")) : {}
}

function releaseCredentials(root, env) {
  if (env.GITHUB_ACTIONS === "true") return env
  return { ...readEnvFile(path.join(root, ".env.release")), ...env }
}

function extensionEnvironment(root, env, file = path.join(root, ".env")) {
  const names = Object.keys(readEnvFile(path.join(root, ".env.example")))
  if (!names.length) throw new Error("No extension settings declared in .env.example")

  const inActions = env.GITHUB_ACTIONS === "true"
  const local = inActions ? {} : readEnvFile(file)
  const lines = names.map((name) => {
    const key = inActions ? `EXTENSION_${name}` : name
    const value = env[key] ?? local[name]
    if (!value?.trim()) throw new Error(`Missing extension setting ${key}`)
    if (/[\r\n"]/.test(value)) throw new Error(`Invalid extension setting ${key}`)
    return `${name}="${value}"\n`
  })
  return { names, contents: lines.join("") }
}

module.exports = { extensionEnvironment, releaseCredentials }

import { rmSync } from "node:fs"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)

const DEFAULT_NODE_ENV = "development"
const WEBPACK_CONFIG_PATH = "../../webpack.config.js"
const BUILD_PROBLEMS_OUTPUT = { all: false, errors: true, warnings: true, colors: true }
const LINE_BREAK_AFTER_BROWSER_RELOAD_STATUS = "\n"

export class ExtensionBuildWatcher {
  #buildTarget
  #compiler
  #webpackConfig

  constructor(buildTarget) {
    this.#buildTarget = buildTarget
  }

  get buildDirectory() {
    return this.#loadWebpackConfig().output.path
  }

  waitForFirstSuccessfulBuild() {
    const webpack = require("webpack")
    const webpackConfig = this.#loadWebpackConfig()
    rmSync(this.buildDirectory, { recursive: true, force: true })

    return new Promise((resolve) => {
      this.#compiler = webpack(webpackConfig, (error, stats) => {
        if (error) {
          console.error(error)
          return
        }
        this.#reportBuild(stats)
        if (!stats.hasErrors()) resolve()
      })
    })
  }

  close() {
    return new Promise((resolve) => this.#compiler.close(resolve))
  }

  #loadWebpackConfig() {
    if (this.#webpackConfig === undefined) {
      process.env.NODE_ENV ??= DEFAULT_NODE_ENV
      process.env.TARGET = this.#buildTarget
      this.#webpackConfig = require(WEBPACK_CONFIG_PATH)
    }
    return this.#webpackConfig
  }

  #reportBuild(stats) {
    const buildDurationInMilliseconds = stats.endTime - stats.startTime
    const buildOutcome = stats.hasErrors() ? "Build failed" : "Built"
    const buildProblems = stats.toString(BUILD_PROBLEMS_OUTPUT)

    process.stdout.write(LINE_BREAK_AFTER_BROWSER_RELOAD_STATUS)
    if (buildProblems) console.log(buildProblems)
    console.log(`${buildOutcome} in ${buildDurationInMilliseconds} ms`)
  }
}

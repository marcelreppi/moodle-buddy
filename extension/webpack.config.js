/* eslint-disable @typescript-eslint/no-var-requires */
const { join } = require("path")
const webpack = require("webpack")
const CopyPlugin = require("copy-webpack-plugin")
const { VueLoaderPlugin } = require("vue-loader")
const TerserPlugin = require("terser-webpack-plugin")
const Dotenv = require("dotenv-webpack")
const CreateFileWebpack = require("create-file-webpack")

const { IS_PROD } = require("./scripts/utils")
const getManifest = require("./src/manifest")
const path = require("path")

// The end-to-end test build is a production build written to its own directory. It reads
// .env.e2e instead of .env, so it cannot pick up the real backend URL; tracking goes to a host
// that only exists inside the test browser (see e2e/README.md).
const IS_E2E = process.env.E2E === "true"

function getEnvFile() {
  if (IS_E2E) return ".env.e2e"
  return IS_PROD ? ".env" : ".env.dev"
}

// The design lab shows the popup in all designs on plain web pages, see src/lab
const IS_LAB = process.env.LAB === "true"

// Development builds get their own directory per browser. A production build (for example from
// `npm run verify`) deletes its output directory first, which would break a running dev session.
function getBuildDirectory() {
  if (IS_LAB) return process.env.LAB_DIR ?? "build-lab"
  if (IS_E2E) return "build-e2e"
  if (IS_PROD) return "build"
  return join("build-dev", process.env.TARGET)
}

const BUILD_DIR = join(__dirname, getBuildDirectory())

console.log(`Webpack is in ${process.env.NODE_ENV || "development"} mode`)

const entries = {
  "popup/app.bundle": [join(__dirname, "src", "popup", "main.ts")],
}

const addExtensionEntry = (pathToFile, customOutputPath) => {
  const pathElements = pathToFile.split("/")
  const [filenameWithoutExtension] = pathElements[pathElements.length - 1].split(".")
  const inputPath = join(__dirname, "src", ...pathElements)
  const outputPath =
    customOutputPath ?? [...pathElements.slice(0, -1), filenameWithoutExtension].join("/")
  entries[outputPath] = inputPath
}

addExtensionEntry("content-scripts/index.ts")
addExtensionEntry("content-scripts/coursePage.ts")
addExtensionEntry("content-scripts/activityPage.ts")
addExtensionEntry("content-scripts/dashboardPage.ts")
addExtensionEntry("content-scripts/videoservicePage.ts")

// addExtensionEntry("background-scripts/downloader.ts")
// addExtensionEntry("background-scripts/extensionListener.ts")
// addExtensionEntry("background-scripts/backgroundScanner.ts")
addExtensionEntry("background-scripts/index.ts", "background")

addExtensionEntry("pages/contact/contact.ts")
addExtensionEntry("pages/information/information.ts")
addExtensionEntry("pages/install/install.ts")
// addExtensionEntry("pages/legal/legal.ts")
addExtensionEntry("pages/options/options.ts")
addExtensionEntry("pages/update/update.ts")

const copyPatterns = [
  { from: "./src/popup/index.html", to: "./popup/index.html" },
  { from: "./src/pages", to: "./pages", globOptions: { ignore: ["**/*.ts"] } },
  { from: "./src/icons", to: "./icons" },
  { from: "../screenshots", to: "./screenshots" },
]

if (IS_LAB) {
  addExtensionEntry("lab/popupEntry.ts", "lab/popup")
  addExtensionEntry("lab/gallery.ts", "lab/gallery")
  copyPatterns.push({ from: "./src/lab/*.html", to: "./lab/[name][ext]" })
}

const IMAGE_FILES = /\.(gif|png|jpe?g|svg)$/i

const imageFileRule = {
  test: IMAGE_FILES,
  type: "asset/resource",
  generator: {
    filename: "images/[hash][ext][query]",
  },
}

// The lab is published as a handful of files, so its popup carries its images
const inlineImageRule = {
  test: IMAGE_FILES,
  type: "asset/inline",
}

module.exports = {
  entry: entries,
  output: {
    path: BUILD_DIR,
    filename: "[name].js",
    // The designs of the popup are imported when they are shown. They still belong into the
    // one bundle of the popup, because the manifest and the pages only know that file.
    asyncChunks: false,
  },
  mode: IS_PROD ? "production" : "development",
  devtool: IS_PROD ? undefined : "inline-source-map",
  watch: !IS_PROD,
  module: {
    rules: [
      {
        test: /\.ts$/,
        loader: "ts-loader",
        exclude: /node_modules/,
        options: {
          appendTsSuffixTo: [/\.vue$/],
        },
      },
      {
        test: /\.vue$/,
        loader: "vue-loader",
      },
      {
        test: /\.css$/,
        use: ["vue-style-loader", "css-loader", "postcss-loader"],
      },
      IS_LAB ? inlineImageRule : imageFileRule,
    ],
  },
  node: {
    global: false,
  },
  resolve: {
    alias: {
      vue: "@vue/runtime-dom",
      canvas: "./canvas-shim.cjs",
      perf_hooks: false,
      "@shared": path.resolve(__dirname, "src", "shared"),
      "@types": path.resolve(__dirname, "src", "types"),
      "@": path.resolve(__dirname, "src"),
    },
    extensions: [".js", ".ts", ".vue", ".json"],
  },
  plugins: [
    new VueLoaderPlugin(),
    new CopyPlugin({
      patterns: copyPatterns,
    }),
    new Dotenv({
      path: getEnvFile(),
    }),
    new webpack.EnvironmentPlugin({
      NODE_ENV: "development",
    }), // Make process.env.NODE_ENV available in code
    new webpack.DefinePlugin({
      global: "window", // Placeholder for global used in any node_modules
    }),
    new CreateFileWebpack({
      path: BUILD_DIR,
      fileName: "manifest.json",
      content: JSON.stringify(getManifest(), null, 2),
    }),
  ],
  optimization: {
    minimize: false,
    minimizer: [new TerserPlugin()],
  },
}

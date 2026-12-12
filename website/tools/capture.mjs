// Run the real extension using its isolated Chromium harness and public Moodle fixtures.
// The original website branch predates that harness, so allow a separate extension checkout.
import { execFileSync } from "node:child_process"
import { copyFileSync, unlinkSync } from "node:fs"
import { resolve } from "node:path"

const cwd = resolve(process.env.EXTENSION_DIR || "../extension")
const spec = "website-capture-" + process.pid + ".spec.ts"
const dest = resolve(cwd, "e2e/tests", spec)
copyFileSync("tools/popups.spec.ts", dest)
try {
  execFileSync("npm", ["run", "test:e2e:run", "--", spec], {
    cwd,
    stdio: "inherit",
    env: { ...process.env, MB_E2E_FIXTURES: "", CAPTURE_DIR: resolve("public/product") },
  })
} finally {
  unlinkSync(dest)
}

import { readFileSync } from "node:fs"
import { expect, it } from "vitest"

interface LockedPackage {
  integrity?: string
}

const lockfile = JSON.parse(readFileSync("package-lock.json", "utf8"))
const lockedPackages: Record<string, LockedPackage> = lockfile.packages
const ROOT_PACKAGE = ""

// npm installs a package without a checksum unchecked. Dependabot has dropped them before.
it("locks every package with a checksum", () => {
  const packagesWithoutChecksum = Object.entries(lockedPackages)
    .filter(([location, { integrity }]) => location !== ROOT_PACKAGE && !integrity)
    .map(([location]) => location)
  expect(packagesWithoutChecksum).toEqual([])
})

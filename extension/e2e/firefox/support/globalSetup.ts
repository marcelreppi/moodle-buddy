import { requireTestBuild } from "../../support/globalSetup"
import { FIREFOX_EXTENSION_DIR } from "./fixtures"

export default function globalSetup(): void {
  requireTestBuild(FIREFOX_EXTENSION_DIR, "npm run build:test:firefox")
}

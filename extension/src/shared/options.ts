import { ExtensionOptions, ExtensionStorage } from "types"
import defaultExtensionOptions from "./defaultExtensionOptions"

/**
 * Reads the options from the extension storage. A content script can run in a tab that was
 * already open before the options were stored for the first time, so the default options are
 * returned when there are none yet.
 */
export async function loadOptions(): Promise<ExtensionOptions> {
  const { options } = (await chrome.storage.local.get("options")) as Partial<ExtensionStorage>
  return options ?? defaultExtensionOptions
}

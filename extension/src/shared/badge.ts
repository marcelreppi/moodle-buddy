import type { ExtensionStorage } from "@types"

export const LOGIN_REQUIRED_BADGE_TEXT = "!"

const NO_BADGE_TEXT = ""

export function getUpdatesBadgeText(nUpdates: number): string {
  if (nUpdates === 0) return NO_BADGE_TEXT

  return nUpdates.toString()
}

export function getGlobalBadgeText(
  storage: Pick<ExtensionStorage, "nUpdates" | "backgroundScanNeedsLogin">
): string {
  if (storage.backgroundScanNeedsLogin) return LOGIN_REQUIRED_BADGE_TEXT

  return getUpdatesBadgeText(storage.nUpdates)
}

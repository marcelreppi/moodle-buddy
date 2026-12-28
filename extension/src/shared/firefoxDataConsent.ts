import { ExtensionStorage } from "types"

const FIREFOX_EXTENSION_PROTOCOL = "moz-extension:"
const TECHNICAL_DATA_PERMISSION = "technicalAndInteraction"

export const USAGE_DATA_CHOICE = {
  WITH_BROWSER_ID: "WITH_BROWSER_ID",
  WITHOUT_BROWSER_ID: "WITHOUT_BROWSER_ID",
  NOTHING: "NOTHING",
} as const
export type UsageDataChoice = (typeof USAGE_DATA_CHOICE)[keyof typeof USAGE_DATA_CHOICE]

// The types of the Chrome API do not know the data permissions of Firefox
type FirefoxPermissions = chrome.permissions.Permissions & { data_collection?: string[] }

const technicalDataPermissions: FirefoxPermissions = {
  data_collection: [TECHNICAL_DATA_PERMISSION],
}

export function isFirefoxExtension(): boolean {
  return chrome.runtime.getURL("").startsWith(FIREFOX_EXTENSION_PROTOCOL)
}

async function getGrantedDataPermissions(): Promise<string[] | undefined> {
  const permissions: FirefoxPermissions = await chrome.permissions.getAll()
  return permissions.data_collection
}

/** Firefox before version 140 does not know data permissions. */
export async function hasFirefoxDataPermissions(): Promise<boolean> {
  return (await getGrantedDataPermissions()) !== undefined
}

export async function getUsageDataChoice(): Promise<UsageDataChoice> {
  const { firefoxUsageDataChoice: savedChoice } = (await chrome.storage.local.get(
    "firefoxUsageDataChoice"
  )) as Partial<ExtensionStorage>

  const grantedDataPermissions = await getGrantedDataPermissions()
  if (!grantedDataPermissions) return savedChoice ?? USAGE_DATA_CHOICE.NOTHING
  if (!grantedDataPermissions.includes(TECHNICAL_DATA_PERMISSION)) return USAGE_DATA_CHOICE.NOTHING

  // Without a saved choice the user has allowed it during the installation. After choosing
  // "nothing" the user can still allow it in the add-on settings, but never allowed the ID.
  const isBrowserIdAllowed =
    savedChoice === undefined || savedChoice === USAGE_DATA_CHOICE.WITH_BROWSER_ID
  return isBrowserIdAllowed
    ? USAGE_DATA_CHOICE.WITH_BROWSER_ID
    : USAGE_DATA_CHOICE.WITHOUT_BROWSER_ID
}

async function updateFirefoxPermission(choice: UsageDataChoice): Promise<boolean> {
  if (choice === USAGE_DATA_CHOICE.NOTHING) {
    await chrome.permissions.remove(technicalDataPermissions)
    return false
  }
  return await chrome.permissions.request(technicalDataPermissions)
}

/**
 * Saves the choice and returns the one that applies, because the user can still decline in the
 * dialog of Firefox. Call it directly in a click handler: Firefox only shows its dialog when
 * nothing is awaited between the click and the request.
 */
export async function saveUsageDataChoice(
  choice: UsageDataChoice,
  canFirefoxAsk: boolean
): Promise<UsageDataChoice> {
  const isAllowed = canFirefoxAsk ? await updateFirefoxPermission(choice) : true
  const firefoxUsageDataChoice = isAllowed ? choice : USAGE_DATA_CHOICE.NOTHING
  await chrome.storage.local.set({ firefoxUsageDataChoice } satisfies Partial<ExtensionStorage>)
  return firefoxUsageDataChoice
}

export async function isBrowserIdAllowed(): Promise<boolean> {
  if (!isFirefoxExtension()) return true
  return (await getUsageDataChoice()) === USAGE_DATA_CHOICE.WITH_BROWSER_ID
}

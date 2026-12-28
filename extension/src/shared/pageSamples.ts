import type { ExtensionStorage, SupportedPage } from "types"
import { getMoodleDiagnostics } from "./moodleDiagnostics"

const MAX_SAMPLES_PER_STRUCTURE = 3
const KEY_SEPARATOR = "|"

/** Pages with the same key come from the same Moodle and are built in the same way. */
export function getPageStructureKey(
  page: Document,
  origin: string,
  pageType: SupportedPage
): string {
  const { moodleGeneration, moodleTheme } = getMoodleDiagnostics(page)
  // The ID of the body names the activity and the course format
  return [origin, pageType, page.body.id, moodleGeneration, moodleTheme].join(KEY_SEPARATOR)
}

async function getSampleCounts(): Promise<Record<string, number>> {
  const { pageSampleCounts } = (await chrome.storage.local.get(
    "pageSampleCounts"
  )) as Partial<ExtensionStorage>
  return pageSampleCounts ?? {}
}

export async function needsPageSample(structureKey: string): Promise<boolean> {
  const sampleCounts = await getSampleCounts()
  return (sampleCounts[structureKey] ?? 0) < MAX_SAMPLES_PER_STRUCTURE
}

export async function countPageSample(structureKey: string): Promise<void> {
  const sampleCounts = await getSampleCounts()
  const pageSampleCounts = {
    ...sampleCounts,
    [structureKey]: (sampleCounts[structureKey] ?? 0) + 1,
  }
  await chrome.storage.local.set({ pageSampleCounts } satisfies Partial<ExtensionStorage>)
}

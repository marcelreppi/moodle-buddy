export const MAX_MISSING_ITEMS_PER_PAGE = 100

interface MissingHrefsInput {
  previouslyMissingHrefs: string[] | undefined
  previouslySeenHrefs: string[] | undefined
  visibleHrefs: string[]
  replacedHrefs?: Iterable<string>
}

/**
 * Returns the addresses of items that were seen on an earlier scan and are not on the page
 * now. They are remembered, up to a limit, so that an item is recognised when it comes back.
 */
export function getMissingHrefs(input: MissingHrefsInput): string[] | undefined {
  const { previouslyMissingHrefs = [], previouslySeenHrefs = [] } = input
  const visibleHrefs = new Set(input.visibleHrefs)
  const replacedHrefs = new Set(input.replacedHrefs)

  const missingHrefs = new Set<string>()
  for (const href of [...previouslyMissingHrefs, ...previouslySeenHrefs]) {
    const isMissing = !visibleHrefs.has(href) && !replacedHrefs.has(href)
    if (isMissing) {
      missingHrefs.add(href)
    }
  }

  if (missingHrefs.size === 0) {
    return undefined
  }
  return [...missingHrefs].slice(-MAX_MISSING_ITEMS_PER_PAGE)
}

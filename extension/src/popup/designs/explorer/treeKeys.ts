const ROW_SELECTOR = "[role='treeitem']"
const FOCUS_STEP_BY_KEY: Record<string, number> = {
  ArrowDown: 1,
  ArrowUp: -1,
}

/** Moves the focus through the rows of a tree with the arrow keys. */
export function moveTreeFocus(event: KeyboardEvent) {
  const step = FOCUS_STEP_BY_KEY[event.key]
  if (step === undefined) return

  const tree = event.currentTarget as HTMLElement
  const rows = Array.from(tree.querySelectorAll<HTMLElement>(ROW_SELECTOR))
  const currentIndex = rows.indexOf(document.activeElement as HTMLElement)
  const nextRow = rows[currentIndex + step]
  if (currentIndex === -1 || nextRow === undefined) return

  event.preventDefault()
  nextRow.focus()
}

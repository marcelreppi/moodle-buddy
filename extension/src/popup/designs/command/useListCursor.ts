import { computed, nextTick, ref, Ref, watch } from "vue"

const CURSOR_SELECTOR = "[data-cursor='true']"
const FIRST_INDEX = 0

/** The highlighted row of a list that is moved with the arrow keys. */
export function useListCursor<T>(items: Ref<T[]>, listElement: Ref<HTMLElement | undefined>) {
  const cursorIndex = ref(FIRST_INDEX)
  const cursorItem = computed<T | undefined>(() => items.value[cursorIndex.value])

  function clamp(index: number): number {
    const lastIndex = Math.max(FIRST_INDEX, items.value.length - 1)
    return Math.min(lastIndex, Math.max(FIRST_INDEX, index))
  }

  async function keepCursorInView() {
    await nextTick()
    listElement.value?.querySelector(CURSOR_SELECTOR)?.scrollIntoView({ block: "nearest" })
  }

  function moveCursor(steps: number) {
    cursorIndex.value = clamp(cursorIndex.value + steps)
    keepCursorInView()
  }

  function setCursor(item: T) {
    const index = items.value.indexOf(item)
    if (index !== -1) {
      cursorIndex.value = index
    }
  }

  function isCursor(item: T): boolean {
    return cursorItem.value === item
  }

  watch(
    () => items.value.length,
    () => {
      cursorIndex.value = clamp(cursorIndex.value)
    }
  )

  return { cursorItem, moveCursor, setCursor, isCursor }
}

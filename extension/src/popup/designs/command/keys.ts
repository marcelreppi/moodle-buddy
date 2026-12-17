import { onMounted, onUnmounted } from "vue"

export const KEY = {
  UP: "ArrowUp",
  DOWN: "ArrowDown",
  LEFT: "ArrowLeft",
  RIGHT: "ArrowRight",
  ENTER: "Enter",
  ESCAPE: "Escape",
  TAB: "Tab",
  SPACE: "Space",
  SLASH: "Slash",
  A: "KeyA",
  D: "KeyD",
  N: "KeyN",
  O: "KeyO",
  S: "KeyS",
} as const

const MODIFIER = {
  MOD: "Mod",
  ALT: "Alt",
  SHIFT: "Shift",
} as const

const COMBO_SEPARATOR = "+"
const NUMPAD_ENTER_CODE = "NumpadEnter"
const SLASH_CHARACTER = "/"
const ACTIVATING_KEYS: string[] = [KEY.ENTER, KEY.SPACE]
const SELF_ACTIVATING_TAGS = ["BUTTON", "A", "SUMMARY", "SELECT"]
const MAC_PLATFORM_PATTERN = /mac|iphone|ipad/i

const isMac = MAC_PLATFORM_PATTERN.test(navigator.platform)

export const KEY_LABEL = {
  MOVE: "↑↓",
  ENTER: "⏎",
  SPACE: "␣",
  TAB: "⇥",
  ESCAPE: "esc",
  EXPAND: "→",
  SLASH: "/",
  SELECT_ALL: isMac ? "⌘A" : "ctrl A",
  SELECT_NEW: isMac ? "⌥N" : "alt N",
  SHIFT_A: "⇧A",
  SHIFT_S: "⇧S",
} as const

function joinCombo(parts: string[]): string {
  return parts.join(COMBO_SEPARATOR)
}

export function withMod(key: string): string {
  return joinCombo([MODIFIER.MOD, key])
}

export function withAlt(key: string): string {
  return joinCombo([MODIFIER.ALT, key])
}

export function withShift(key: string): string {
  return joinCombo([MODIFIER.SHIFT, key])
}

function getBaseKey(event: KeyboardEvent): string {
  if (event.code === NUMPAD_ENTER_CODE) return KEY.ENTER
  return event.code
}

/** A name like "Mod+KeyA" for a key press. Letters are named by their place on the keyboard. */
export function getKeyCombo(event: KeyboardEvent): string {
  // The slash needs Shift on many keyboards, so it is named by what it types
  if (event.key === SLASH_CHARACTER) return KEY.SLASH

  const parts: string[] = []
  if (event.ctrlKey || event.metaKey) parts.push(MODIFIER.MOD)
  if (event.altKey) parts.push(MODIFIER.ALT)
  if (event.shiftKey) parts.push(MODIFIER.SHIFT)
  parts.push(getBaseKey(event))
  return joinCombo(parts)
}

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement && !target.readOnly
}

// Enter and Space on a focused button belong to that button
function isActivatingFocusedControl(event: KeyboardEvent, combo: string): boolean {
  const isControl =
    event.target instanceof HTMLElement && SELF_ACTIVATING_TAGS.includes(event.target.tagName)
  return isControl && ACTIVATING_KEYS.includes(combo)
}

type KeyAction = () => boolean | void
export type KeyBindings = Record<string, KeyAction | undefined>

/**
 * Runs the action of a pressed key for as long as the component is shown. An action that returns
 * false did nothing, and the key then does what it always does.
 */
export function useKeyBindings(getBindings: (isTyping: boolean) => KeyBindings) {
  function onKeyDown(event: KeyboardEvent) {
    const combo = getKeyCombo(event)
    if (isActivatingFocusedControl(event, combo)) return

    const action = getBindings(isTypingTarget(event.target))[combo]
    if (action === undefined) return

    const wasHandled = action() !== false
    if (wasHandled) {
      event.preventDefault()
    }
  }

  onMounted(() => document.addEventListener("keydown", onKeyDown))
  onUnmounted(() => document.removeEventListener("keydown", onKeyDown))
}

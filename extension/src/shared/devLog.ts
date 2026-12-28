import { isDev } from "./environment"

export interface DevLogEntry {
  loggedAtMillis: number
  text: string
}

const DEV_LOG_STORAGE_KEY = "devLog"
const MAX_ENTRIES = 100

let lastWrite: Promise<void> = Promise.resolve()

export async function loadDevLog(): Promise<DevLogEntry[]> {
  const storage = await chrome.storage.session.get(DEV_LOG_STORAGE_KEY)
  return (storage[DEV_LOG_STORAGE_KEY] as DevLogEntry[] | undefined) ?? []
}

async function appendEntry(entry: DevLogEntry): Promise<void> {
  const entries = [...(await loadDevLog()), entry].slice(-MAX_ENTRIES)
  await chrome.storage.session.set({ [DEV_LOG_STORAGE_KEY]: entries })
}

/** Shows a line in the dev tools of the popup. Does nothing in a production build. */
export function addDevLogEntry(text: string): Promise<void> {
  if (!isDev) return Promise.resolve()

  const entry: DevLogEntry = { loggedAtMillis: Date.now(), text }
  lastWrite = lastWrite.then(() => appendEntry(entry))
  return lastWrite
}

export async function clearDevLog(): Promise<void> {
  await chrome.storage.session.remove(DEV_LOG_STORAGE_KEY)
}

export function onDevLogChange(listener: () => void): void {
  chrome.storage.session.onChanged.addListener((changes) => {
    if (changes[DEV_LOG_STORAGE_KEY]) {
      listener()
    }
  })
}

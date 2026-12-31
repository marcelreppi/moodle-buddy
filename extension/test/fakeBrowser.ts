import { vi } from "vitest"

type Listener = (...args: any[]) => unknown

interface FakeEvent {
  addListener(listener: Listener): void
  emit(...args: unknown[]): Promise<void>
}

function createEvent(): FakeEvent {
  const listeners: Listener[] = []
  return {
    addListener: (listener) => listeners.push(listener),
    async emit(...args) {
      await Promise.all(listeners.map((listener) => listener(...args)))
    },
  }
}

interface FakePort {
  name: string
  onMessage: FakeEvent
  onDisconnect: FakeEvent
  postMessage(message: unknown): void
  disconnect(): void
}

function createPortPair(name: string): [FakePort, FakePort] {
  let isOpen = true
  const createPort = (getOtherEnd: () => FakePort): FakePort => ({
    name,
    onMessage: createEvent(),
    onDisconnect: createEvent(),
    postMessage(message) {
      if (!isOpen) {
        throw new Error("Attempting to use a disconnected port object")
      }
      const copy = structuredClone(message)
      queueMicrotask(() => void getOtherEnd().onMessage.emit(copy, getOtherEnd()))
    },
    disconnect() {
      if (!isOpen) return
      isOpen = false
      queueMicrotask(() => void getOtherEnd().onDisconnect.emit(getOtherEnd()))
    },
  })
  const client: FakePort = createPort(() => server)
  const server: FakePort = createPort(() => client)
  return [client, server]
}

interface BrowserDownload {
  url: string
  filename?: string
}

export const TAB_ID = 7
const USER_CANCELED = "USER_CANCELED"

/**
 * The browser as content scripts and the background script see it: one storage, messages that
 * reach every registered listener, ports, and downloads that a test ends by hand. Both kinds of
 * script register on the same object, so a message is told apart by its command alone.
 */
export function createFakeBrowser(storedValues: Record<string, unknown> = {}) {
  let local: Record<string, unknown> = structuredClone(storedValues)
  const onMessage = createEvent()
  const onConnect = createEvent()
  const onDownloadChanged = createEvent()
  const sent: any[] = []
  const sentToTab: any[] = []
  const downloads: BrowserDownload[] = []
  const detailsByDownloadId = new Map<number, object>()
  let isTabOpen = true
  let isNextConnectionCut = false

  function read(keys?: string | string[] | null): Record<string, unknown> {
    if (keys === undefined || keys === null) {
      return structuredClone(local)
    }
    const wantedKeys = typeof keys === "string" ? [keys] : keys
    const values = Object.fromEntries(
      wantedKeys.filter((key) => key in local).map((key) => [key, local[key]])
    )
    return structuredClone(values)
  }

  async function changeDownload(id: number, state: string, error?: string) {
    await onDownloadChanged.emit({
      id,
      state: { current: state, previous: "in_progress" },
      ...(error === undefined ? {} : { error: { current: error } }),
    })
  }

  const chrome = {
    action: { setBadgeBackgroundColor: vi.fn(), setBadgeText: vi.fn() },
    storage: {
      local: {
        get: vi.fn(async (keys?: string | string[] | null) => read(keys)),
        set: vi.fn(async (items: Record<string, unknown>) => {
          local = { ...local, ...structuredClone(items) }
        }),
        remove: vi.fn(async () => undefined),
      },
    },
    runtime: {
      onMessage,
      onConnect,
      getManifest: () => ({ version: "0.0.0" }),
      getURL: (path: string) => `chrome-extension://test/${path}`,
      sendMessage: vi.fn(async (message: unknown) => {
        sent.push(message)
        await Promise.resolve()
        await onMessage.emit(structuredClone(message), { tab: { id: TAB_ID } })
      }),
      connect({ name }: { name: string }): FakePort {
        const [client, server] = createPortPair(name)
        if (isNextConnectionCut) {
          isNextConnectionCut = false
          queueMicrotask(() => server.disconnect())
        } else {
          queueMicrotask(() => void onConnect.emit(server))
        }
        return client
      },
    },
    tabs: {
      sendMessage: vi.fn(async (tabId: number, message: unknown) => {
        if (!isTabOpen) {
          throw new Error("Could not establish connection. Receiving end does not exist.")
        }
        sentToTab.push(message)
        await Promise.resolve()
        await onMessage.emit(structuredClone(message), {})
      }),
    },
    downloads: {
      onChanged: onDownloadChanged,
      download: vi.fn(async (download: BrowserDownload) => downloads.push(download)),
      search: vi.fn(async ({ id }: { id: number }) => [
        { fileSize: 0, ...detailsByDownloadId.get(id) },
      ]),
      // Like the browser, which reports the interruption after it has confirmed the cancel
      cancel: vi.fn(async (id: number) => {
        setTimeout(() => void changeDownload(id, "interrupted", USER_CANCELED), 0)
      }),
      removeFile: vi.fn(async () => undefined),
      erase: vi.fn(async () => []),
    },
  }

  return {
    chrome,
    sent,
    sentToTab,
    downloads,
    storage: () => read() as any,
    setStorage(items: Record<string, unknown>) {
      local = { ...local, ...structuredClone(items) }
    },
    closeTab() {
      isTabOpen = false
    },
    /** Like the browser, which closes the connections of a page that it puts aside. */
    cutNextConnection() {
      isNextConnectionCut = true
    },
    /** Sends a message like the popup does to the page it belongs to. */
    sendFromPopup: (message: unknown) => onMessage.emit(structuredClone(message), {}),
    /** Sends a message to the background script like a page does. */
    sendFromPage: (message: unknown) => chrome.runtime.sendMessage(message),
    /** What the browser tells about a download once it is complete, e.g. `mime`. */
    describeDownload(id: number, details: object) {
      detailsByDownloadId.set(id, details)
    },
    completeDownload: (id: number) => changeDownload(id, "complete"),
    interruptDownload: (id: number, error = "NETWORK_FAILED") =>
      changeDownload(id, "interrupted", error),
  }
}

export type FakeBrowser = ReturnType<typeof createFakeBrowser>

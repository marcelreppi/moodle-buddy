import { DOMParser } from "linkedom"
import { afterEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import type { BackgroundCourseScanMessage, BackgroundCourseScanResultMessage } from "types"

const SCANNER_LISTENER_REGISTERED_KEY = Symbol.for("moodleBuddy.backgroundScannerRegistered")
const COURSE_ORIGIN = "https://moodle.example.edu"
const COURSE_LINK = `${COURSE_ORIGIN}/course/view.php?id=101`
const EXISTING_RESOURCE = `${COURSE_ORIGIN}/mod/resource/view.php?id=1`
const NEW_RESOURCE = `${COURSE_ORIGIN}/mod/resource/view.php?id=2`

const COURSE_HTML = `
  <html><body class="format-weeks">
    <div class="page-header-headings"><h1>Algorithms</h1></div>
    <main id="region-main">
      <li id="module-1" class="activity resource">
        <a href="${EXISTING_RESOURCE}"><span class="instancename">Slides 1</span></a>
      </li>
      <li id="module-2" class="activity resource">
        <a href="${NEW_RESOURCE}"><span class="instancename">Slides 2</span></a>
      </li>
    </main>
  </body></html>`

type ConnectListener = (port: chrome.runtime.Port) => void
type PortMessageListener = (message: BackgroundCourseScanMessage) => Promise<void>

const originalChrome = chrome

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[SCANNER_LISTENER_REGISTERED_KEY]
  vi.unstubAllGlobals()
  vi.stubGlobal("chrome", originalChrome)
  vi.resetModules()
})

function stubScannerEnvironment() {
  const connectListeners: ConnectListener[] = []
  const localStorage: Record<string, unknown> = {
    options: defaultExtensionOptions,
    courseData: {
      [COURSE_LINK]: {
        seenResources: [EXISTING_RESOURCE],
        newResources: [],
        seenActivities: [],
        newActivities: [],
      },
    },
  }

  const addConnectListener = vi.fn((listener: ConnectListener) => {
    connectListeners.push(listener)
  })

  vi.stubGlobal("DOMParser", DOMParser)
  vi.stubGlobal("chrome", {
    ...originalChrome,
    runtime: {
      ...originalChrome.runtime,
      onConnect: {
        addListener: addConnectListener,
      },
    },
    storage: {
      local: {
        get: vi.fn(async (key?: string) => (key ? { [key]: localStorage[key] } : localStorage)),
        set: vi.fn(async (items: Record<string, unknown>) => {
          Object.assign(localStorage, items)
        }),
      },
    },
  })

  return { connectListeners, addConnectListener }
}

describe("content-scripts/backgroundScanner", () => {
  it("registers the onConnect listener only once across repeated injections", async () => {
    const { addConnectListener } = stubScannerEnvironment()

    await import("../backgroundScanner")
    vi.resetModules()
    await import("../backgroundScanner")

    expect(addConnectListener).toHaveBeenCalledTimes(1)
  })

  it("scans a course message over the port and reports the update count", async () => {
    const { connectListeners } = stubScannerEnvironment()

    await import("../backgroundScanner")

    let messageListener: PortMessageListener | undefined
    const postedMessages: BackgroundCourseScanResultMessage[] = []
    const disconnect = vi.fn()
    const port = {
      name: COMMANDS.BG_COURSE_SCAN,
      onMessage: {
        addListener: (listener: PortMessageListener) => {
          messageListener = listener
        },
      },
      postMessage: vi.fn((message: BackgroundCourseScanResultMessage) => {
        postedMessages.push(message)
      }),
      disconnect,
    } as unknown as chrome.runtime.Port

    connectListeners[0](port)
    await messageListener?.({
      command: COMMANDS.BG_COURSE_SCAN,
      href: COURSE_LINK,
      html: COURSE_HTML,
    })

    expect(postedMessages).toEqual([
      {
        command: COMMANDS.BG_COURSE_SCAN_RESULT,
        nUpdates: 1,
      },
    ])
    expect(disconnect).toHaveBeenCalledOnce()
  })
})

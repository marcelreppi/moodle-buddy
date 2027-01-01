import { parseHTML } from "linkedom"
import { afterEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import CoursePage from "@/models/CoursePage"
import { Message, PageScanResultMessage } from "@/types"
import { initMoodlePage } from "../shared"

const ORIGIN = "https://moodle.example.edu"
const COURSE_LINK = `${ORIGIN}/course/view.php?id=1`
const RESOURCE_HREF = `${ORIGIN}/mod/resource/view.php?id=10`
const SCAN_ERROR_MESSAGE = "Failed to scan page"

const COURSE_HTML = `
  <html><head><script>M.cfg = {"theme":"boost","sesskey":"private"};</script></head>
  <body class="format-weeks">
    <div class="page-header-headings"><h1>Course 1</h1></div>
    <main id="region-main">
      <li id="module-10" class="activity resource">
        <a href="${RESOURCE_HREF}">
          <span class="instancename">Lecture Notes</span>
        </a>
      </li>
    </main>
  </body></html>`

function setupMoodlePage(scanImplementation?: () => Promise<void>) {
  const local: Record<string, unknown> = {
    courseData: {},
    options: defaultExtensionOptions,
  }
  const sent: Message[] = []
  const listeners: ((message: Message) => unknown)[] = []

  vi.stubGlobal("chrome", {
    runtime: {
      sendMessage: vi.fn((message: Message) => {
        sent.push(message)
      }),
      onMessage: {
        addListener: (listener: (message: Message) => unknown) => {
          listeners.push(listener)
        },
      },
    },
    storage: {
      local: {
        get: vi.fn(async (key?: string | string[]) => {
          if (Array.isArray(key)) {
            return Object.fromEntries(key.map((entry) => [entry, local[entry]]))
          }
          if (key !== undefined) {
            return { [key]: local[key] }
          }
          return local
        }),
        set: vi.fn(async (items: Record<string, unknown>) => {
          Object.assign(local, items)
        }),
      },
    },
  })

  const { document } = parseHTML(COURSE_HTML)
  vi.stubGlobal("document", document)
  vi.stubGlobal("location", { href: COURSE_LINK })

  const page = new CoursePage(COURSE_LINK, document, defaultExtensionOptions)
  if (scanImplementation !== undefined) {
    vi.spyOn(page, "scan").mockImplementation(scanImplementation)
  }

  initMoodlePage(page)

  return {
    page,
    sent,
    async openPopup(): Promise<Message[]> {
      const countBeforeOpen = sent.length
      await Promise.all(listeners.map((listener) => listener({ command: COMMANDS.INIT_SCAN })))
      return sent.slice(countBeforeOpen)
    },
  }
}

describe("initMoodlePage", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("sends ERROR_VIEW on INIT_SCAN when page.scan() failed before the popup opened", async () => {
    const { sent, openPopup } = setupMoodlePage(() => Promise.reject(new Error(SCAN_ERROR_MESSAGE)))

    await vi.waitFor(() => {
      expect(sent).toContainEqual({ command: COMMANDS.ERROR_VIEW })
    })

    const messagesOnPopupOpen = await openPopup()

    expect(messagesOnPopupOpen).toEqual([{ command: COMMANDS.ERROR_VIEW }])
  })

  it("sends SCAN_RESULT on INIT_SCAN when page.scan() succeeded before the popup opened", async () => {
    const { page, sent, openPopup } = setupMoodlePage()

    await vi.waitFor(() => {
      expect(sent.some((message) => message.command === COMMANDS.SCAN_RESULT)).toBe(true)
    })

    const messagesOnPopupOpen = await openPopup()

    expect(messagesOnPopupOpen).toEqual([
      {
        command: COMMANDS.SCAN_RESULT,
        courseLink: COURSE_LINK,
        resources: page.resources,
        activities: page.activities,
      } satisfies PageScanResultMessage,
    ])
    expect(page.resources.map((resource) => resource.href)).toEqual([RESOURCE_HREF])
  })

  it("waits for an in-flight scan before sending ERROR_VIEW", async () => {
    let rejectScan!: (reason: Error) => void
    const pendingScan = new Promise<void>((_, reject) => {
      rejectScan = reject
    })

    const { sent, openPopup } = setupMoodlePage(() => pendingScan)

    const messagesWhileScanning = await openPopup()
    expect(messagesWhileScanning).toEqual([])

    rejectScan(new Error(SCAN_ERROR_MESSAGE))

    await vi.waitFor(() => {
      expect(sent).toContainEqual({ command: COMMANDS.ERROR_VIEW })
    })
  })
})

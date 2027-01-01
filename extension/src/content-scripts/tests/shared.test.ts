import { parseHTML } from "linkedom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { COMMANDS } from "@shared/constants"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"
import CoursePage from "@/models/CoursePage"
import {
  CourseData,
  Message,
  PageScanResultMessage,
  SetBadgeMessage,
  UpdateCountByCourseLink,
} from "types"
import { initMoodlePage } from "../shared"

const ORIGIN = "https://moodle.example.edu"
const COURSE_LINK = `${ORIGIN}/course/view.php?id=101`
const OTHER_COURSE_LINK = `${ORIGIN}/course/view.php?id=102`

const SEEN_FILE = `${ORIGIN}/mod/resource/view.php?id=11`
const NEW_FILE = `${ORIGIN}/mod/resource/view.php?id=12`
const UPDATED_FILE = `${ORIGIN}/mod/resource/view.php?id=13`
const REAPPEARED_FILE = `${ORIGIN}/mod/resource/view.php?id=14`
const NEW_ACTIVITY = `${ORIGIN}/mod/forum/view.php?id=15`
const REAPPEARED_ACTIVITY = `${ORIGIN}/mod/forum/view.php?id=16`

const DATE_AT_LAST_VISIT = "Mon, 01 Jun 2026 08:00:00 GMT"
const DATE_NOW = "Tue, 02 Jun 2026 08:00:00 GMT"
const INITIAL_UPDATE_COUNT = 5
const EXPECTED_INITIAL_HEAD_REQUESTS = 4

function fileModule(href: string, name: string): string {
  return `
    <li id="module-${new URL(href).searchParams.get("id")}" class="activity resource">
      <a href="${href}"><span class="instancename">${name}</span></a>
    </li>`
}

function forumModule(href: string, name: string): string {
  return `
    <li id="module-${new URL(href).searchParams.get("id")}" class="activity forum">
      <a href="${href}"><span class="instancename">${name}</span></a>
    </li>`
}

const COURSE_HTML = `
  <html><body class="format-weeks">
    <div class="page-header-headings"><h1>Course 101</h1></div>
    <main id="region-main">
      ${fileModule(SEEN_FILE, "Seen file")}
      ${fileModule(NEW_FILE, "New file")}
      ${fileModule(UPDATED_FILE, "Updated file")}
      ${fileModule(REAPPEARED_FILE, "Reappeared file")}
      ${forumModule(NEW_ACTIVITY, "New forum")}
      ${forumModule(REAPPEARED_ACTIVITY, "Reappeared forum")}
    </main>
  </body></html>`

const SECOND_COURSE_HTML = `
  <html><body class="format-weeks">
    <div class="page-header-headings"><h1>Course 102</h1></div>
    <main id="region-main">
      ${fileModule(SEEN_FILE, "Seen file")}
    </main>
  </body></html>`

function isPageScanResult(message: Message): message is PageScanResultMessage {
  return message.command === COMMANDS.SCAN_RESULT && "resources" in message
}

function badgeMessagesOf(messages: Message[]): SetBadgeMessage[] {
  return messages.filter(
    (message): message is SetBadgeMessage => message.command === COMMANDS.SET_BADGE
  )
}

function setupCourseEnvironment() {
  const options = { ...defaultExtensionOptions, detectFileUpdates: true }
  const local: Record<string, unknown> = {
    options,
    nUpdates: INITIAL_UPDATE_COUNT,
    nUpdatesByCourseLink: {
      [COURSE_LINK]: INITIAL_UPDATE_COUNT,
    },
    courseData: {
      [COURSE_LINK]: {
        seenResources: [SEEN_FILE, UPDATED_FILE],
        newResources: [],
        missingResources: [REAPPEARED_FILE],
        seenActivities: [],
        newActivities: [],
        missingActivities: [REAPPEARED_ACTIVITY],
        lastModifiedHeaders: {
          [SEEN_FILE]: DATE_AT_LAST_VISIT,
          [UPDATED_FILE]: DATE_AT_LAST_VISIT,
        },
      },
    },
  }
  const lastModifiedByHref: Record<string, string> = {
    [SEEN_FILE]: DATE_AT_LAST_VISIT,
    [NEW_FILE]: DATE_NOW,
    [UPDATED_FILE]: DATE_NOW,
    [REAPPEARED_FILE]: DATE_AT_LAST_VISIT,
  }

  const sent: Message[] = []
  const listeners: ((message: Message) => unknown)[] = []
  const addListener = vi.fn((listener: (message: Message) => unknown) => {
    listeners.push(listener)
  })
  const removeListener = vi.fn((listener: (message: Message) => unknown) => {
    const index = listeners.indexOf(listener)
    if (index !== -1) {
      listeners.splice(index, 1)
    }
  })

  vi.stubGlobal("chrome", {
    runtime: {
      sendMessage: vi.fn((message: Message) => {
        sent.push(message)
      }),
      onMessage: {
        addListener,
        removeListener,
      },
    },
    storage: {
      local: {
        get: vi.fn(async (key?: string) => (key ? { [key]: local[key] } : local)),
        set: vi.fn(async (items: Record<string, unknown>) => {
          Object.assign(local, items)
        }),
      },
    },
  })
  vi.stubGlobal("location", { href: COURSE_LINK })

  const fetchMock = vi.fn(async (url: string) => ({
    headers: {
      get: () => lastModifiedByHref[url] ?? null,
    },
  }))
  vi.stubGlobal("fetch", fetchMock)

  return {
    options,
    sent,
    listeners,
    addListener,
    removeListener,
    fetchMock,
    storedCourseData(link: string): CourseData {
      return (local.courseData as Record<string, CourseData>)[link]
    },
    storedUpdateCounts(): {
      nUpdates: number | undefined
      nUpdatesByCourseLink: UpdateCountByCourseLink | undefined
    } {
      return {
        nUpdates: local.nUpdates as number | undefined,
        nUpdatesByCourseLink: local.nUpdatesByCourseLink as UpdateCountByCourseLink | undefined,
      }
    },
    async dispatch(message: Message): Promise<Message[]> {
      const before = sent.length
      await Promise.all(listeners.map((listener) => listener(message)))
      return sent.slice(before)
    },
  }
}

async function waitForScanCount(sent: Message[], expectedCount: number): Promise<void> {
  await vi.waitFor(() => {
    const scanResults = sent.filter(isPageScanResult)
    expect(scanResults).toHaveLength(expectedCount)
  })
}

describe("initMoodlePage", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("marks resources and activities as seen without rescanning or sending HEAD requests", async () => {
    const env = setupCourseEnvironment()
    const courseDocument = parseHTML(COURSE_HTML).document
    const page = new CoursePage(COURSE_LINK, courseDocument, env.options)

    initMoodlePage(page)
    await waitForScanCount(env.sent, 1)

    expect(env.fetchMock).toHaveBeenCalledTimes(EXPECTED_INITIAL_HEAD_REQUESTS)
    expect(page.getNumberOfUpdates()).toBe(INITIAL_UPDATE_COUNT)

    const scanSpy = vi.spyOn(page, "scan")
    env.fetchMock.mockClear()

    const messages = await env.dispatch({ command: COMMANDS.MARK_AS_SEEN })

    expect(scanSpy).not.toHaveBeenCalled()
    expect(env.fetchMock).not.toHaveBeenCalled()

    const storedCourseData = env.storedCourseData(COURSE_LINK)
    expect(storedCourseData).toMatchObject({
      seenResources: [SEEN_FILE, UPDATED_FILE, REAPPEARED_FILE, NEW_FILE],
      newResources: [],
      seenActivities: [REAPPEARED_ACTIVITY, NEW_ACTIVITY],
      newActivities: [],
      lastModifiedHeaders: {
        [SEEN_FILE]: DATE_AT_LAST_VISIT,
        [NEW_FILE]: DATE_NOW,
        [UPDATED_FILE]: DATE_NOW,
        [REAPPEARED_FILE]: DATE_AT_LAST_VISIT,
      },
    })
    expect(storedCourseData.reappearedResources).toBeUndefined()
    expect(storedCourseData.reappearedActivities).toBeUndefined()

    expect(page.getNumberOfUpdates()).toBe(0)
    expect(page.resources.every((r) => !r.isNew && !r.isUpdated && !r.isReappeared)).toBe(true)
    expect(page.activities.every((a) => !a.isNew && !a.isUpdated && !a.isReappeared)).toBe(true)

    expect(env.storedUpdateCounts()).toEqual({
      nUpdates: 0,
      nUpdatesByCourseLink: {
        [COURSE_LINK]: 0,
      },
    })
    expect(badgeMessagesOf(messages)).toEqual([
      { command: COMMANDS.SET_BADGE, text: "", global: false },
    ])

    const initScanMessages = await env.dispatch({ command: COMMANDS.INIT_SCAN })
    const scanResult = initScanMessages.find(isPageScanResult)
    expect(scanResult).toBeDefined()
    expect(
      [...(scanResult?.resources ?? []), ...(scanResult?.activities ?? [])].filter(
        (item) => item.isNew || item.isUpdated || item.isReappeared
      )
    ).toEqual([])
  })

  it("replaces the previous message listener when initialized again", async () => {
    const env = setupCourseEnvironment()
    const firstPage = new CoursePage(COURSE_LINK, parseHTML(COURSE_HTML).document, env.options)
    const secondPage = new CoursePage(
      OTHER_COURSE_LINK,
      parseHTML(SECOND_COURSE_HTML).document,
      env.options
    )

    initMoodlePage(firstPage)
    await waitForScanCount(env.sent, 1)
    const firstListener = env.listeners[0]
    env.removeListener.mockClear()

    initMoodlePage(secondPage)
    await waitForScanCount(env.sent, 2)

    expect(env.removeListener).toHaveBeenCalledTimes(1)
    expect(env.removeListener).toHaveBeenCalledWith(firstListener)
    expect(env.listeners).toHaveLength(1)

    const initScanMessages = await env.dispatch({ command: COMMANDS.INIT_SCAN })
    const scanResults = initScanMessages.filter(isPageScanResult)
    expect(scanResults).toHaveLength(1)
    expect(scanResults[0].courseLink).toBe(OTHER_COURSE_LINK)
  })
})

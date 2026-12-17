import { vi } from "vitest"
import { Message, Resource, ResourceTypes } from "@types"

interface ResourceSeed {
  name: string
  type?: ResourceTypes
  section?: string
  sectionIndex?: number
  isNew?: boolean
  isUpdated?: boolean
  selected?: boolean
}

let nextResourceIndex = 1

export function buildResource(seed: ResourceSeed): Resource {
  const resourceIndex = nextResourceIndex++
  return {
    href: `https://moodle.test/mod/resource/view.php?id=${resourceIndex}`,
    name: seed.name,
    type: seed.type ?? "file",
    section: seed.section ?? "",
    sectionIndex: seed.sectionIndex ?? 0,
    resourceIndex,
    isNew: seed.isNew ?? false,
    isUpdated: seed.isUpdated ?? false,
    selected: seed.selected ?? false,
  }
}

/** Replaces the browser API and returns what the popup sent and a way to answer it. */
export function stubBrowser() {
  const listeners: ((message: Message) => void)[] = []
  const sentToTab: Message[] = []
  const sentToRuntime: Message[] = []

  vi.stubGlobal("chrome", {
    runtime: {
      onMessage: {
        addListener: (listener: (message: Message) => void) => listeners.push(listener),
      },
      sendMessage: (message: Message) => sentToRuntime.push(message),
    },
    tabs: {
      sendMessage: (_tabId: number, message: Message) => sentToTab.push(message),
    },
  })

  function receive(message: Message) {
    listeners.forEach((listener) => listener(message))
  }

  function getCommandsSentToTab(): string[] {
    return sentToTab.map((message) => message.command)
  }

  return { receive, sentToTab, sentToRuntime, getCommandsSentToTab }
}

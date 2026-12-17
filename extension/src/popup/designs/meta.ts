export const DESIGN_ID = {
  CLASSIC: "classic",
  SLATE: "slate",
  FOCUS: "focus",
  COMMAND: "command",
  EXPLORER: "explorer",
} as const

export type DesignId = (typeof DESIGN_ID)[keyof typeof DESIGN_ID]

export interface DesignMeta {
  id: DesignId
  name: string
  tagline: string
  highlights: string[]
  width: number
  hasThemes: boolean
}

const CLASSIC_WIDTH = 400

export const DESIGNS: DesignMeta[] = [
  {
    id: DESIGN_ID.CLASSIC,
    name: "Classic",
    tagline: "The popup as it is today",
    highlights: ["Unchanged, for comparison"],
    width: CLASSIC_WIDTH,
    hasThemes: false,
  },
  {
    id: DESIGN_ID.SLATE,
    name: "Slate",
    tagline: "One calm checklist instead of two tabs",
    highlights: [
      "Files grouped by course section, filter chips and search in one list",
      "The button always says what it will do",
      "Result stays on screen with failures and a way to the downloads folder",
    ],
    width: 400,
    hasThemes: true,
  },
  {
    id: DESIGN_ID.FOCUS,
    name: "Focus",
    tagline: "One big button for the thing you came for",
    highlights: [
      "Leads with what is new and offers it as the main action",
      "Picking single files is one step away, never in the way",
      "Large type and targets, nothing to learn",
    ],
    width: 380,
    hasThemes: true,
  },
  {
    id: DESIGN_ID.COMMAND,
    name: "Command",
    tagline: "Type, arrow, Enter: built for the keyboard",
    highlights: [
      "Search is focused when the popup opens",
      "Arrow keys move, Space ticks, Enter downloads",
      "Dense rows that show a whole course without scrolling",
    ],
    width: 440,
    hasThemes: true,
  },
  {
    id: DESIGN_ID.EXPLORER,
    name: "Explorer",
    tagline: "See the folders before they land on your disk",
    highlights: [
      "Shows the course as the folder tree that will be saved",
      "Tick whole sections with one click",
      "File name parts are switches with a live example",
    ],
    width: 420,
    hasThemes: true,
  },
]

export const DEFAULT_DESIGN_ID: DesignId = DESIGN_ID.CLASSIC

export function findDesign(id: string | null | undefined): DesignMeta | undefined {
  return DESIGNS.find((design) => design.id === id)
}

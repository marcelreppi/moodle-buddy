import { DESIGNS, DesignMeta } from "../popup/designs/meta"
import { LAB_FRAMES, LabFrame } from "./scenarios"

const MODE = { OVERVIEW: "overview", DESIGN: "design", COMPARE: "compare" } as const
type Mode = (typeof MODE)[keyof typeof MODE]

const THEME = { LIGHT: "light", DARK: "dark" } as const
const THEMES: string[] = Object.values(THEME)
const ACCENTS = ["red", "blue", "violet", "emerald"]
const DEFAULT_ACCENT = "red"
const DEFAULT_DESIGN_INDEX = 1
const OVERVIEW_FRAME_IDS = ["course-new", "dashboard", "course-download-failed"]
const MAX_POPUP_HEIGHT = 600
const MIN_POPUP_HEIGHT = 80
const TOAST_MS = 2200
const SIZE_MESSAGE_TYPE = "mb-lab-size"
const ACTION_MESSAGE_TYPE = "mb-lab-action"
const FRAME_LIST_SEPARATOR = ","
const LOCAL_PROTOCOLS = ["file:", "http:"]

interface LabState {
  mode: Mode
  designId: string
  frameId: string
  theme: string
  accent: string
}

const query = new URLSearchParams(location.search)
const requestedFrameIds = query.get("frames")?.split(FRAME_LIST_SEPARATOR)
// Somewhere else the links to single popups and the address of the lab are not ours to use
const isLocal = LOCAL_PROTOCOLS.includes(location.protocol)

function getRequestedMode(): Mode {
  const requestedMode = query.get("mode") ?? (query.has("design") ? MODE.DESIGN : MODE.OVERVIEW)
  const isKnownMode = Object.values(MODE).includes(requestedMode as Mode)
  return isKnownMode ? (requestedMode as Mode) : MODE.OVERVIEW
}

function getSystemTheme(): string {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? THEME.DARK : THEME.LIGHT
}

const state: LabState = {
  mode: getRequestedMode(),
  designId: query.get("design") ?? DESIGNS[DEFAULT_DESIGN_INDEX].id,
  frameId: query.get("frame") ?? LAB_FRAMES[0].id,
  theme: query.get("theme") ?? getSystemTheme(),
  accent: query.get("accent") ?? DEFAULT_ACCENT,
}

function getElement(id: string): HTMLElement {
  return document.getElementById(id) as HTMLElement
}

function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = ""
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  return element
}

function isRequestedFrame(frame: LabFrame): boolean {
  return requestedFrameIds === undefined || requestedFrameIds.includes(frame.id)
}

function findDesign(): DesignMeta {
  return DESIGNS.find((design) => design.id === state.designId) ?? DESIGNS[DEFAULT_DESIGN_INDEX]
}

function findFrame(frameId = state.frameId): LabFrame {
  return LAB_FRAMES.find((frame) => frame.id === frameId) ?? LAB_FRAMES[0]
}

function getPopupQuery(design: DesignMeta, frame: LabFrame): string {
  const parameters = new URLSearchParams({
    design: design.id,
    scenario: frame.scenarioId,
    theme: state.theme,
  })
  if (state.accent !== DEFAULT_ACCENT) parameters.set("accent", state.accent)
  if (frame.action !== undefined) parameters.set("action", frame.action)
  if (frame.freezeAt !== undefined) parameters.set("freezeAt", String(frame.freezeAt))
  return `?${parameters}`
}

function createCaption(title: string, description: string, popupURL: string) {
  const caption = createElement("figcaption")
  caption.append(createElement("strong", "", title), createElement("span", "", description))
  if (isLocal) {
    const link = createElement("a", "", "open alone")
    link.href = popupURL
    link.target = "_blank"
    caption.append(createElement("span", "", " · "), link)
  }
  return caption
}

function createFigure(design: DesignMeta, frame: LabFrame, title: string, description: string) {
  const popupQuery = getPopupQuery(design, frame)
  const popupURL = `popup.html${popupQuery}`

  const iframe = createElement("iframe")
  iframe.name = popupQuery
  iframe.src = popupURL
  iframe.loading = "lazy"
  iframe.title = `${design.name}: ${frame.title}`
  iframe.style.width = `${design.width}px`

  const stage = createElement("div", "stage")
  stage.append(iframe)

  const figure = createElement("figure")
  figure.append(createCaption(title, description, popupURL), stage)
  return figure
}

function createHighlights(design: DesignMeta) {
  const highlights = createElement("ul")
  design.highlights.forEach((highlight) => highlights.append(createElement("li", "", highlight)))
  return highlights
}

function createFrameRow(figures: HTMLElement[]) {
  const row = createElement("div", "frames")
  row.append(...figures)
  return row
}

function createOverviewSection(design: DesignMeta) {
  const section = createElement("section", "design")

  const heading = createElement("div", "design-heading")
  const title = createElement("h2", "", design.name)
  const tagline = createElement("p", "", design.tagline)
  const showAll = createElement("button", "text-button", "See all 19 situations")
  showAll.addEventListener("click", () => update({ mode: MODE.DESIGN, designId: design.id }))
  heading.append(title, tagline, createHighlights(design), showAll)

  const figures = OVERVIEW_FRAME_IDS.map((frameId) => {
    const frame = findFrame(frameId)
    return createFigure(design, frame, frame.title, frame.description)
  })
  section.append(heading, createFrameRow(figures))
  return section
}

function renderOverview(content: HTMLElement) {
  const intro = createElement("div", "intro")
  intro.append(
    createElement("h2", "", "Four new directions, next to the popup of today"),
    createElement(
      "p",
      "",
      "Every frame below is the real popup code running on made-up Moodle data. Click around: tick files, search, start a download. Nothing is downloaded and nothing leaves this page."
    ),
    createElement(
      "p",
      "",
      "Use View to see one design in all 19 situations or one situation in all designs. Theme and Accent repaint everything."
    )
  )
  content.append(intro, ...DESIGNS.map(createOverviewSection))
}

function renderDesign(content: HTMLElement) {
  const design = findDesign()
  const intro = createElement("div", "intro")
  intro.append(
    createElement("h2", "", design.name),
    createElement("p", "", design.tagline),
    createHighlights(design)
  )
  const figures = LAB_FRAMES.filter(isRequestedFrame).map((frame) =>
    createFigure(design, frame, frame.title, frame.description)
  )
  content.append(intro, createFrameRow(figures))
}

function renderCompare(content: HTMLElement) {
  const frame = findFrame()
  const intro = createElement("div", "intro")
  intro.append(
    createElement("h2", "", frame.title),
    createElement("p", "", `${frame.description}, in every design`)
  )
  const figures = DESIGNS.map((design) => createFigure(design, frame, design.name, design.tagline))
  content.append(intro, createFrameRow(figures))
}

const RENDERERS: Record<Mode, (content: HTMLElement) => void> = {
  overview: renderOverview,
  design: renderDesign,
  compare: renderCompare,
}

interface Choice {
  value: string
  text: string
}

function createControl(label: string, control: HTMLElement) {
  const wrapper = createElement("div", "control")
  wrapper.append(createElement("span", "", label), control)
  return wrapper
}

function createSegments(
  label: string,
  choices: Choice[],
  current: string,
  onChoose: (value: string) => void
) {
  const segments = createElement("div", "segments")
  choices.forEach(({ value, text }) => {
    const button = createElement("button", "", text)
    button.setAttribute("aria-pressed", String(value === current))
    button.addEventListener("click", () => onChoose(value))
    segments.append(button)
  })
  return createControl(label, segments)
}

function createFrameSelect() {
  const select = createElement("select")
  select.id = "frame-select"
  LAB_FRAMES.forEach((frame) => {
    const option = createElement("option", "", frame.title)
    option.value = frame.id
    option.selected = frame.id === state.frameId
    select.append(option)
  })
  select.addEventListener("change", () => update({ frameId: select.value }))
  return createControl("Situation", select)
}

function toChoice(value: string): Choice {
  return { value, text: value[0].toUpperCase() + value.slice(1) }
}

function renderControls() {
  const controls = getElement("controls")
  controls.replaceChildren()

  const modeChoices = [
    { value: MODE.OVERVIEW, text: "Overview" },
    { value: MODE.DESIGN, text: "One design" },
    { value: MODE.COMPARE, text: "One situation" },
  ]
  controls.append(
    createSegments("View", modeChoices, state.mode, (mode) => update({ mode: mode as Mode }))
  )

  if (state.mode === MODE.DESIGN) {
    const designChoices = DESIGNS.map((design) => ({ value: design.id, text: design.name }))
    controls.append(
      createSegments("Design", designChoices, state.designId, (designId) => update({ designId }))
    )
  }
  if (state.mode === MODE.COMPARE) {
    controls.append(createFrameSelect())
  }

  controls.append(
    createSegments("Theme", THEMES.map(toChoice), state.theme, (theme) => update({ theme })),
    createSegments("Accent", ACCENTS.map(toChoice), state.accent, (accent) => update({ accent }))
  )
}

function saveStateToURL() {
  if (!isLocal) return

  const parameters = new URLSearchParams({
    mode: state.mode,
    design: state.designId,
    frame: state.frameId,
    theme: state.theme,
    accent: state.accent,
  })
  history.replaceState(null, "", `?${parameters}`)
}

function render() {
  document.documentElement.dataset.labTheme = state.theme
  renderControls()

  const content = getElement("content")
  content.replaceChildren()
  RENDERERS[state.mode](content)
}

function update(changes: Partial<LabState>) {
  Object.assign(state, changes)
  saveStateToURL()
  render()
  window.scrollTo({ top: 0 })
}

function findFrameOfWindow(source: MessageEventSource | null): HTMLIFrameElement | undefined {
  const iframes = Array.from(document.querySelectorAll("iframe"))
  return iframes.find((iframe) => iframe.contentWindow === source)
}

let toastTimer: ReturnType<typeof setTimeout>

function showToast(text: string) {
  const toast = getElement("toast")
  toast.textContent = text
  toast.classList.add("visible")
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.classList.remove("visible"), TOAST_MS)
}

function resizeFrame(source: MessageEventSource | null, popupHeight: number) {
  const iframe = findFrameOfWindow(source)
  if (iframe === undefined) return

  const height = Math.max(MIN_POPUP_HEIGHT, Math.min(MAX_POPUP_HEIGHT, popupHeight))
  iframe.style.height = `${height}px`
}

window.addEventListener("message", (event) => {
  if (event.data?.type === SIZE_MESSAGE_TYPE) {
    resizeFrame(event.source, event.data.height)
  }
  if (event.data?.type === ACTION_MESSAGE_TYPE) {
    showToast(`In the browser: ${event.data.description}`)
  }
})

render()

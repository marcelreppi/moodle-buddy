import { describe, expect, it } from "vitest"
import { ref } from "vue"

import {
  getSelectionState,
  groupBySection,
  matchesFilter,
  RESOURCE_FILTER,
  SELECTION_STATE,
  useResourceSelection,
} from "../selection"
import { buildResource } from "./testHelpers"

function buildCourse() {
  return ref([
    buildResource({ name: "Syllabus", section: "General", sectionIndex: 1 }),
    buildResource({ name: "Lecture 1 slides", section: "Week 1", sectionIndex: 2 }),
    buildResource({ name: "Reading pack", type: "folder", section: "Week 1", sectionIndex: 2 }),
    buildResource({ name: "Lecture 2 slides", section: "Week 2", sectionIndex: 3, isNew: true }),
    buildResource({ name: "Formula sheet", section: "Week 2", sectionIndex: 3, isUpdated: true }),
    buildResource({ name: "Assignment 1", type: "activity", section: "Week 2", sectionIndex: 3 }),
  ])
}

describe("groupBySection", () => {
  it("keeps the order of the course and puts files of one section together", () => {
    const sections = groupBySection(buildCourse().value)

    expect(sections.map((section) => section.name)).toEqual(["General", "Week 1", "Week 2"])
    expect(sections[1].resources.map((r) => r.name)).toEqual(["Lecture 1 slides", "Reading pack"])
  })

  it("tells sections with the same name apart by their position", () => {
    const sections = groupBySection([
      buildResource({ name: "A", section: "Topic", sectionIndex: 1 }),
      buildResource({ name: "B", section: "Topic", sectionIndex: 2 }),
    ])

    expect(sections).toHaveLength(2)
  })
})

describe("matchesFilter", () => {
  it("counts updated files as new", () => {
    const updated = buildResource({ name: "Formula sheet", isUpdated: true })

    expect(matchesFilter(updated, RESOURCE_FILTER.NEW)).toBe(true)
  })

  it("tells files and folders apart", () => {
    const folder = buildResource({ name: "Reading pack", type: "folder" })

    expect(matchesFilter(folder, RESOURCE_FILTER.FOLDERS)).toBe(true)
    expect(matchesFilter(folder, RESOURCE_FILTER.FILES)).toBe(false)
  })
})

describe("getSelectionState", () => {
  it("tells none, some and all apart", () => {
    const first = buildResource({ name: "A" })
    const second = buildResource({ name: "B" })

    expect(getSelectionState([first, second])).toBe(SELECTION_STATE.NONE)
    first.selected = true
    expect(getSelectionState([first, second])).toBe(SELECTION_STATE.SOME)
    second.selected = true
    expect(getSelectionState([first, second])).toBe(SELECTION_STATE.ALL)
  })
})

describe("useResourceSelection", () => {
  it("leaves activities out, because they cannot be downloaded", () => {
    const selection = useResourceSelection(buildCourse())

    expect(selection.counts.value).toMatchObject({ all: 5, files: 4, folders: 1 })
  })

  it("counts new and updated files", () => {
    const selection = useResourceSelection(buildCourse())

    expect(selection.counts.value).toMatchObject({ new: 1, updated: 1, newOrUpdated: 2 })
  })

  it("selects only what is new", () => {
    const selection = useResourceSelection(buildCourse())
    selection.selectAll()

    selection.selectNewOrUpdated()

    expect(selection.selected.value.map((r) => r.name)).toEqual([
      "Lecture 2 slides",
      "Formula sheet",
    ])
  })

  it("keeps the selection of files that a search hides", () => {
    const selection = useResourceSelection(buildCourse())
    selection.selectAll()

    selection.search.value = "lecture"

    expect(selection.visible.value).toHaveLength(2)
    expect(selection.counts.value.selected).toBe(5)
    expect(selection.isFiltered.value).toBe(true)
  })

  it("ticks and unticks only what is shown", () => {
    const selection = useResourceSelection(buildCourse())
    selection.filter.value = RESOURCE_FILTER.FOLDERS

    selection.toggleVisible()
    expect(selection.selected.value.map((r) => r.name)).toEqual(["Reading pack"])

    selection.toggleVisible()
    expect(selection.counts.value.selected).toBe(0)
  })

  it("ticks a whole section and unticks it again", () => {
    const selection = useResourceSelection(buildCourse())
    const weekOne = selection.sections.value[1]

    selection.toggleSection(weekOne)
    expect(selection.counts.value.selected).toBe(2)

    selection.toggleSection(weekOne)
    expect(selection.counts.value.selected).toBe(0)
  })

  it("searches a text that is not a valid expression as it is", () => {
    const selection = useResourceSelection(buildCourse())

    selection.search.value = "("

    expect(selection.visible.value).toHaveLength(0)
  })
})

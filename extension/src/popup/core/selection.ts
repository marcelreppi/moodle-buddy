import { computed, ref, Ref } from "vue"
import { Resource } from "@types"
import { isFile, isFolder, isVideoServiceVideo, matchesSearch } from "@shared/resourceHelpers"

export const RESOURCE_FILTER = {
  ALL: "ALL",
  NEW: "NEW",
  FILES: "FILES",
  FOLDERS: "FOLDERS",
} as const

export type ResourceFilter = (typeof RESOURCE_FILTER)[keyof typeof RESOURCE_FILTER]

export const SELECTION_STATE = {
  NONE: "NONE",
  SOME: "SOME",
  ALL: "ALL",
} as const

export type SelectionState = (typeof SELECTION_STATE)[keyof typeof SELECTION_STATE]

export interface ResourceSection {
  key: string
  name: string
  resources: Resource[]
}

export interface ResourceCounts {
  all: number
  files: number
  folders: number
  newOrUpdated: number
  new: number
  updated: number
  selected: number
}

export function isDownloadable(resource: Resource): boolean {
  return isFile(resource) || isFolder(resource) || isVideoServiceVideo(resource)
}

export function isNewOrUpdated(resource: Resource): boolean {
  return resource.isNew || resource.isUpdated
}

function isFileLike(resource: Resource): boolean {
  return isFile(resource) || isVideoServiceVideo(resource)
}

const FILTER_PREDICATES: Record<ResourceFilter, (resource: Resource) => boolean> = {
  ALL: () => true,
  NEW: isNewOrUpdated,
  FILES: isFileLike,
  FOLDERS: isFolder,
}

export function matchesFilter(resource: Resource, filter: ResourceFilter): boolean {
  return FILTER_PREDICATES[filter](resource)
}

export function groupBySection(resources: Resource[]): ResourceSection[] {
  const sectionsByKey = new Map<string, ResourceSection>()
  for (const resource of resources) {
    const key = `${resource.sectionIndex}|${resource.section}`
    const section = sectionsByKey.get(key) ?? { key, name: resource.section, resources: [] }
    section.resources.push(resource)
    sectionsByKey.set(key, section)
  }
  return [...sectionsByKey.values()]
}

export function getSelectionState(resources: Resource[]): SelectionState {
  const selectedCount = resources.filter((r) => r.selected).length
  if (selectedCount === 0) return SELECTION_STATE.NONE
  if (selectedCount === resources.length) return SELECTION_STATE.ALL
  return SELECTION_STATE.SOME
}

export function setSelected(resources: Resource[], isSelected: boolean) {
  resources.forEach((resource) => {
    resource.selected = isSelected
  })
}

/** Ticks everything unless everything is ticked already, like a "select all" checkbox. */
export function toggleSelected(resources: Resource[]) {
  const isEverythingSelected = getSelectionState(resources) === SELECTION_STATE.ALL
  setSelected(resources, !isEverythingSelected)
}

export function useResourceSelection(allResources: Ref<Resource[]>) {
  const filter = ref<ResourceFilter>(RESOURCE_FILTER.ALL)
  const search = ref("")

  const downloadable = computed(() => allResources.value.filter(isDownloadable))
  const selected = computed(() => downloadable.value.filter((r) => r.selected))

  const visible = computed(() =>
    downloadable.value.filter((resource) => {
      const isInFilter = matchesFilter(resource, filter.value)
      const isInSearch = search.value === "" || matchesSearch(resource.name, search.value)
      return isInFilter && isInSearch
    })
  )
  const sections = computed(() => groupBySection(visible.value))
  const hasNamedSections = computed(() => sections.value.some((section) => section.name !== ""))

  const counts = computed<ResourceCounts>(() => ({
    all: downloadable.value.length,
    files: downloadable.value.filter(isFileLike).length,
    folders: downloadable.value.filter(isFolder).length,
    newOrUpdated: downloadable.value.filter(isNewOrUpdated).length,
    new: downloadable.value.filter((r) => r.isNew).length,
    updated: downloadable.value.filter((r) => r.isUpdated && !r.isNew).length,
    selected: selected.value.length,
  }))

  const visibleSelectionState = computed(() => getSelectionState(visible.value))
  const isFiltered = computed(() => visible.value.length !== downloadable.value.length)

  function toggle(resource: Resource) {
    resource.selected = !resource.selected
  }

  function selectOnly(resources: Resource[]) {
    setSelected(downloadable.value, false)
    setSelected(resources, true)
  }

  function selectAll() {
    setSelected(downloadable.value, true)
  }

  function selectNone() {
    setSelected(downloadable.value, false)
  }

  function selectNewOrUpdated() {
    selectOnly(downloadable.value.filter(isNewOrUpdated))
  }

  function selectVisibleOnly() {
    selectOnly(visible.value)
  }

  function toggleVisible() {
    toggleSelected(visible.value)
  }

  function toggleSection(section: ResourceSection) {
    toggleSelected(section.resources)
  }

  function resetView() {
    filter.value = RESOURCE_FILTER.ALL
    search.value = ""
  }

  return {
    filter,
    search,
    downloadable,
    selected,
    visible,
    sections,
    hasNamedSections,
    counts,
    visibleSelectionState,
    isFiltered,
    toggle,
    selectAll,
    selectNone,
    selectNewOrUpdated,
    selectVisibleOnly,
    toggleVisible,
    toggleSection,
    resetView,
  }
}

export type ResourceSelection = ReturnType<typeof useResourceSelection>

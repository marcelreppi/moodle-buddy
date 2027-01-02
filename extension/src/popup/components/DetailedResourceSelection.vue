<template>
  <div class="flex flex-col items-center pt-1">
    <div class="flex items-start w-full border-b border-gray-300">
      <input
        ref="searchInputElement"
        v-model="searchInput"
        class="flex-1 min-w-0 px-2 pb-1.5 text-sm"
        type="text"
        placeholder="Search by name, or type:pdf"
      />
      <button
        v-if="hasSearchInput"
        class="mr-1 text-gray-400 hover:text-gray-600 hover:cursor-pointer"
        type="button"
        title="Clear search"
        aria-label="Clear search"
        @click="clearSearch"
      >
        <XMarkIcon class="size-4 mt-0.5" />
      </button>
      <button
        class="text-gray-400 hover:text-gray-600 hover:cursor-pointer"
        type="button"
        title="How to search by file type"
        aria-label="How to search by file type"
        @click="openSearchHelpPage"
      >
        <QuestionMarkCircleIcon class="size-4 mt-0.5" />
      </button>
    </div>
    <div
      v-if="hasFilteredResources"
      class="flex flex-col w-full pr-3.5 mt-1 text-sm max-h-56 overflow-y-scroll scrollbar"
      @mousedown="isMousePressedInList = true"
    >
      <label class="category">
        <span>All</span>
        <div>
          <input
            class="mt-1"
            type="checkbox"
            :checked="areAllSelected(filteredResources)"
            @change="setSelected(filteredResources, $event)"
          />
        </div>
      </label>
      <div v-for="group in visibleGroups" :key="group.name">
        <label class="category">
          <span>{{ group.name }}</span>
          <div>
            <input
              class="mt-1"
              type="checkbox"
              :checked="areAllSelected(group.resources)"
              @change="setSelected(group.resources, $event)"
            />
          </div>
        </label>
        <label
          v-for="resource in group.resources"
          :key="resource.href"
          :data-href="resource.href"
          class="resource"
          @mouseenter="selectWhileDragging($event, resource)"
          @mouseleave="selectWhileDragging($event, resource)"
        >
          <ResourceTypeIcon class="type-icon" :resource="resource" />
          <span class="resource">{{ resource.name }}</span>
          <div>
            <ArrowTopRightOnSquareIcon
              class="size-4 mt-0.5"
              @click.prevent="openURL(resource.href)"
            />
          </div>
          <div>
            <input v-model="resource.selected" type="checkbox" class="mt-1" />
          </div>
        </label>
      </div>
    </div>
    <div role="status" aria-live="polite" class="w-full">
      <div v-if="showEmptyState" class="flex flex-col items-center w-full py-6 px-2 text-center">
        <p class="text-sm text-gray-600">{{ emptyState.message }}</p>
        <p v-if="emptyState.hint" class="mt-1 text-xs text-gray-500">{{ emptyState.hint }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue"
import type { Resource } from "types"
import { getResourceMatcher, hasUnknownFileTypeTerm } from "@shared/resourceSearch"
import { getVisibleResourceGroups } from "../resourceGroups"
import ResourceTypeIcon from "./ResourceTypeIcon.vue"
import useNavigation from "../composables/useNavigation"
import { onlyNewResources } from "../state"
import {
  ArrowTopRightOnSquareIcon,
  QuestionMarkCircleIcon,
  XMarkIcon,
} from "@heroicons/vue/24/outline"

interface EmptyStateCopy {
  message: string
  hint?: string
}

const PRIMARY_MOUSE_BUTTON = 1
const EMPTY_SEARCH_STATE: EmptyStateCopy = {
  message: "No matching files",
}
const EMPTY_NEW_RESOURCES_SEARCH_STATE: EmptyStateCopy = {
  message: "No new or updated files match this search",
}
const UNKNOWN_TYPE_SEARCH_STATE: EmptyStateCopy = {
  message: "No files match this search.",
  hint: "Unknown file type - click ? to see supported types.",
}

const props = defineProps<{ resources: Resource[] }>()

const { openURL, openSearchHelpPage } = useNavigation()

const isMousePressedInList = ref(false)
const searchInput = ref("")
const searchInputElement = ref<HTMLInputElement | null>(null)
const hasSearchInput = computed(() => searchInput.value !== "")
const matchesSearch = computed(() => getResourceMatcher(searchInput.value))
const hasUnknownTypeSearch = computed(() => hasUnknownFileTypeTerm(searchInput.value))

const filteredResources = computed(() =>
  props.resources.filter((resource) => {
    const isNewOrUpdated = resource.isNew || resource.isUpdated
    const isHiddenByNewFilter = onlyNewResources.value && !isNewOrUpdated
    return !isHiddenByNewFilter && matchesSearch.value(resource)
  })
)

const hasFilteredResources = computed(() => filteredResources.value.length > 0)
const hasResources = computed(() => props.resources.length > 0)
const showEmptyState = computed(() => hasResources.value && !hasFilteredResources.value)
const emptyState = computed<EmptyStateCopy>(() => {
  if (hasUnknownTypeSearch.value) {
    return UNKNOWN_TYPE_SEARCH_STATE
  }
  if (onlyNewResources.value) {
    return EMPTY_NEW_RESOURCES_SEARCH_STATE
  }
  return EMPTY_SEARCH_STATE
})

const visibleGroups = computed(() => getVisibleResourceGroups(filteredResources.value))

function clearSearch() {
  searchInput.value = ""
  searchInputElement.value?.focus()
}

function areAllSelected(resources: Resource[]): boolean {
  return resources.every((resource) => resource.selected)
}

function setSelected(resources: Resource[], event: Event) {
  if (!(event.target instanceof HTMLInputElement)) {
    return
  }

  for (const resource of resources) {
    resource.selected = event.target.checked
  }
}

function selectWhileDragging(event: MouseEvent, resource: Resource) {
  const isDragging = isMousePressedInList.value && event.buttons === PRIMARY_MOUSE_BUTTON
  if (isDragging) {
    resource.selected = true
  }
}

function releaseMouse() {
  isMousePressedInList.value = false
}

// The mouse can be released anywhere, also outside of the list
onMounted(() => window.addEventListener("mouseup", releaseMouse))
onUnmounted(() => window.removeEventListener("mouseup", releaseMouse))
</script>

<style scoped>
label.resource {
  display: grid;
  grid-template-columns: auto minmax(0, 12fr) 1fr 1fr;
}

label.category {
  display: grid;
  grid-template-columns: 10fr 1fr;
  font-weight: 600;
  padding: 5px 0px;
}

label:hover {
  cursor: pointer;
  background-color: #dcdcdc53;
}

label .type-icon {
  padding-left: 10px;
}

label span.resource {
  text-align: left;
  word-wrap: break-word;
  padding-left: 6px;
  padding-right: 5px;
}

label div {
  display: flex;
  justify-content: flex-end;
  align-items: flex-start;
}

label input {
  border: none;
}
</style>

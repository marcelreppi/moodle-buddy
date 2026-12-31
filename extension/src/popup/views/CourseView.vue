<template>
  <files-view-layout
    view="course"
    :course-link="courseLink"
    :resources="resources"
    :activities="activities"
    @download="onDownload"
    @mark-as-seen="onMarkAsSeen"
  >
    <template #simple-selection>
      <label>
        <input v-model="downloadFiles" type="checkbox" :disabled="disableFilesCb" />
        <span class="ml-1">{{ nSelectableFiles }} file(s) (PDF, etc.)</span>
      </label>
      <label>
        <input v-model="downloadFolders" type="checkbox" :disabled="disableFoldersCb" />
        <span class="ml-1">{{ nSelectableFolders }} folder(s)</span>
      </label>
    </template>

    <template #detailed-selection>
      <detailed-resource-selection :resources="resources" />
    </template>
  </files-view-layout>
</template>

<script setup lang="ts">
import { ref, computed, watch } from "vue"
import { sendEvent } from "@shared/helpers"
import { isFile, isFolder } from "@shared/resourceHelpers"
import { Resource, Activity, Message, PageScanResultMessage, PageUpdateMessage } from "@types"
import FilesViewLayout from "../components/FilesViewLayout.vue"
import DetailedResourceSelection from "../components/DetailedResourceSelection.vue"
import { options, currentSelectionTab, onlyNewResources, sendToActiveTab } from "../state"
import { COMMANDS } from "@shared/constants"
import { isFromOtherTab } from "../messageSender"

// Resources
const resources = ref<Resource[]>([])
const activities = ref<Activity[]>([])
const courseLink = ref("")
const nFiles = computed(() => resources.value.filter(isFile).length)
const nNewFiles = computed(() => resources.value.filter((r) => isFile(r) && r.isNew).length)
const nUpdatedFiles = computed(() => resources.value.filter((r) => isFile(r) && r.isUpdated).length)
const nFolders = computed(() => resources.value.filter(isFolder).length)
const nNewFolders = computed(() => resources.value.filter((r) => isFolder(r) && r.isNew).length)
const nUpdatedFolders = computed(
  () => resources.value.filter((r) => isFolder(r) && r.isUpdated).length
)
const nNewAndUpdatedResources = computed(
  () => nNewFiles.value + nUpdatedFiles.value + nNewFolders.value + nUpdatedFolders.value
)
const nNewOrReappearedActivities = computed(
  () => activities.value.filter((a) => a.isNew || a.isReappeared).length
)

// Checkboxes
const downloadFiles = ref(false)
const downloadFolders = ref(false)
const nSelectableFiles = computed(() => {
  if (onlyNewResources.value) {
    return nNewFiles.value + nUpdatedFiles.value
  }
  return nFiles.value
})
const nSelectableFolders = computed(() => {
  if (onlyNewResources.value) {
    return nNewFolders.value + nUpdatedFolders.value
  }
  return nFolders.value
})
const disableFilesCb = computed(() => nSelectableFiles.value === 0)
const disableFoldersCb = computed(() => nSelectableFolders.value === 0)
const setCheckboxState = () => {
  downloadFiles.value = !disableFilesCb.value
  downloadFolders.value = !disableFoldersCb.value
}
const setSelected = (isOfType: (resource: Resource) => boolean, isChecked: boolean) =>
  resources.value.filter(isOfType).forEach((r) => {
    if (onlyNewResources.value) {
      r.selected = isChecked && (r.isNew || r.isUpdated)
    } else {
      r.selected = isChecked
    }
  })
const setFilesSelected = () => setSelected(isFile, downloadFiles.value)
const setFoldersSelected = () => setSelected(isFolder, downloadFolders.value)
// The filter only hides resources in the detailed selection. What stays listed stays selected.
const deselectHiddenResources = () => {
  if (!onlyNewResources.value) {
    return
  }
  resources.value
    .filter((resource) => !resource.isNew && !resource.isUpdated)
    .forEach((resource) => (resource.selected = false))
}
const selectForOnlyNewSetting = () => {
  if (currentSelectionTab.value?.id === "detailed") {
    deselectHiddenResources()
    return
  }

  setCheckboxState()
  setFilesSelected()
  setFoldersSelected()
}
watch(onlyNewResources, selectForOnlyNewSetting)
watch(downloadFiles, setFilesSelected)
watch(downloadFolders, setFoldersSelected)

// Selection Tab
watch(currentSelectionTab, () => {
  if (currentSelectionTab.value?.id === "simple") {
    setCheckboxState()
  } else if (currentSelectionTab.value?.id === "detailed") {
    downloadFiles.value = false
    downloadFolders.value = false
  }

  setFilesSelected()
  setFoldersSelected()
})

// Download
const onDownload = (selectedResources: Resource[]) => {
  const eventParts = ["download-course-page", currentSelectionTab.value?.id]
  if (onlyNewResources.value) {
    eventParts.push("only-new")
  }
  sendEvent(eventParts.join("-"), true, { numberOfFiles: selectedResources.length })
}

// Mark as seen
const onMarkAsSeen = () => {
  sendEvent("mark-as-seen-course-page", true)
  resources.value.forEach((r) => {
    r.isNew = false
    r.isUpdated = false
    r.isReappeared = false
  })
}

// The selection stays as the student made it, unless it is limited to new and updated resources
const showUpdateAfterDownload = ({ resources: updatedResources }: PageUpdateMessage) => {
  const updatedResourcesByHref = new Map(updatedResources.map((r) => [r.href, r]))
  resources.value.forEach((resource) => {
    const updatedResource = updatedResourcesByHref.get(resource.href)
    if (!updatedResource) return

    resource.isNew = updatedResource.isNew
    resource.isUpdated = updatedResource.isUpdated
    resource.isReappeared = updatedResource.isReappeared
    resource.lastModified = updatedResource.lastModified
  })

  if (!onlyNewResources.value) {
    return
  }

  if (nNewAndUpdatedResources.value === 0) {
    onlyNewResources.value = false
    return
  }
  selectForOnlyNewSetting()
}

chrome.runtime.onMessage.addListener(async (message: Message, sender) => {
  const { command } = message
  if (command === COMMANDS.PAGE_UPDATE && !isFromOtherTab(sender)) {
    showUpdateAfterDownload(message as PageUpdateMessage)
    return
  }

  if (command === COMMANDS.SCAN_RESULT && !isFromOtherTab(sender)) {
    const {
      resources: detectedResources,
      activities: detectedActivities,
      courseLink: scannedCourseLink,
    } = message as PageScanResultMessage
    courseLink.value = scannedCourseLink
    resources.value = detectedResources.map((r) => ({ ...r, selected: false }))
    activities.value = detectedActivities

    if (nNewAndUpdatedResources.value > 0) {
      onlyNewResources.value = options.value?.onlyNewResources ?? false
    }

    if (nNewOrReappearedActivities.value > 0) {
      sendToActiveTab({
        command: COMMANDS.UPDATE_ACTIVITIES,
      } satisfies Message)
    }

    setCheckboxState()
    setFilesSelected()
    setFoldersSelected()
  }
})

sendToActiveTab({
  command: COMMANDS.INIT_SCAN,
} satisfies Message)
</script>

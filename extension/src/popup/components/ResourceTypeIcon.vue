<template>
  <span
    class="flex"
    role="img"
    :title="resourceType.description"
    :aria-label="resourceType.description"
  >
    <component :is="resourceType.icon" class="size-4 mt-0.5" :class="resourceType.color" />
  </span>
</template>

<script setup lang="ts">
import { computed, type Component } from "vue"
import {
  ArchiveBoxIcon,
  BookOpenIcon,
  CircleStackIcon,
  CodeBracketIcon,
  CodeBracketSquareIcon,
  DocumentIcon,
  DocumentTextIcon,
  FilmIcon,
  FolderIcon,
  MusicalNoteIcon,
  PhotoIcon,
  PresentationChartBarIcon,
  TableCellsIcon,
} from "@heroicons/vue/24/outline"
import type { Resource } from "types"
import { type FileType, getLabelOfFileType, getSearchTermsOfFileType } from "@shared/fileTypes"
import { isFolder } from "@shared/resourceHelpers"
import { TYPE_FILTER_PREFIX } from "@shared/resourceSearch"

interface Appearance {
  icon: Component
  color: string
}

interface DescribedAppearance extends Appearance {
  description: string
}

const APPEARANCE_BY_FILE_TYPE: Record<FileType, Appearance> = {
  PDF: { icon: DocumentTextIcon, color: "text-red-600" },
  DOCUMENT: { icon: DocumentTextIcon, color: "text-blue-600" },
  PRESENTATION: { icon: PresentationChartBarIcon, color: "text-orange-600" },
  SPREADSHEET: { icon: TableCellsIcon, color: "text-green-600" },
  ARCHIVE: { icon: ArchiveBoxIcon, color: "text-yellow-700" },
  VIDEO: { icon: FilmIcon, color: "text-purple-600" },
  AUDIO: { icon: MusicalNoteIcon, color: "text-pink-600" },
  IMAGE: { icon: PhotoIcon, color: "text-teal-600" },
  TEXT: { icon: DocumentIcon, color: "text-gray-500" },
  MARKUP: { icon: CodeBracketSquareIcon, color: "text-gray-500" },
  SOURCE_CODE: { icon: CodeBracketIcon, color: "text-gray-500" },
  DATABASE: { icon: CircleStackIcon, color: "text-gray-500" },
  EBOOK: { icon: BookOpenIcon, color: "text-amber-700" },
}
const FOLDER: DescribedAppearance = {
  icon: FolderIcon,
  color: "text-gray-500",
  description: "Folder",
}
const FILE_OF_UNKNOWN_TYPE: DescribedAppearance = {
  icon: DocumentIcon,
  color: "text-gray-400",
  description: "File of an unknown type",
}

const props = defineProps<{ resource: Resource }>()

function describeFileType(fileType: FileType): string {
  const [searchTerm] = getSearchTermsOfFileType(fileType)
  return `${getLabelOfFileType(fileType)} - search with ${TYPE_FILTER_PREFIX}${searchTerm}`
}

const resourceType = computed<DescribedAppearance>(() => {
  if (isFolder(props.resource)) {
    return FOLDER
  }

  const { fileType } = props.resource
  if (fileType === undefined) {
    return FILE_OF_UNKNOWN_TYPE
  }

  return { ...APPEARANCE_BY_FILE_TYPE[fileType], description: describeFileType(fileType) }
})
</script>

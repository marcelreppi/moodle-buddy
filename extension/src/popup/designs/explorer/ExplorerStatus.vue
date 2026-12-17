<template>
  <div v-if="view === POPUP_VIEW.LOADING" class="p-3 bg-ui-surface" aria-label="Loading">
    <div class="flex items-center gap-2">
      <FolderIcon class="size-4 text-ui-border-strong" />
      <div class="ex-skeleton w-2/5"></div>
    </div>
    <div class="ex-children mt-1.5 py-1 space-y-2.5">
      <div
        v-for="width in SKELETON_ROW_WIDTHS"
        :key="width"
        class="ex-skeleton"
        :style="{ width }"
      ></div>
    </div>
  </div>

  <explorer-empty
    v-else-if="view === POPUP_VIEW.ERROR"
    :icon="ExclamationTriangleIcon"
    icon-class="text-ui-warning"
    title="This page could not be read"
    text="Something went wrong while Moodle Buddy looked for files. A short report helps to fix it for you and everyone on your Moodle."
  >
    <button class="ex-button ex-button-primary" @click="openContactPage">
      Report this problem
    </button>
  </explorer-empty>

  <explorer-empty
    v-else
    :icon="StarIcon"
    icon-class="text-ui-warning"
    :title="downloadedFilesText"
    :text="ratingText"
  >
    <button class="ex-button ex-button-primary" @click="onRateClick">Rate Moodle Buddy</button>
    <div class="mt-2">
      <button class="text-[11.5px] text-ui-subtle ex-link" @click="onAvoidRateClick">
        Not now
      </button>
    </div>
  </explorer-empty>
</template>

<script setup lang="ts">
import { computed } from "vue"
import { ExclamationTriangleIcon, FolderIcon, StarIcon } from "@heroicons/vue/20/solid"
import { isFirefox } from "@shared/helpers"
import useNavigation from "../../composables/useNavigation"
import useRating from "../../composables/useRating"
import { POPUP_VIEW, PopupView } from "../../core/usePopup"
import { rateHintLevel } from "../../state"
import ExplorerEmpty from "./ExplorerEmpty.vue"

const SKELETON_ROW_WIDTHS = ["58%", "44%", "67%", "51%", "38%"]

defineProps<{ view: PopupView }>()

const { openContactPage } = useNavigation()
const { rateHintLevels, onRateClick, onAvoidRateClick } = useRating()

const storeName = isFirefox ? "Firefox Add-on Store" : "Chrome Web Store"
const ratingText = `If Moodle Buddy saves you time, a rating in the ${storeName} helps other students to find it.`
const downloadedFilesText = computed(
  () => `More than ${rateHintLevels[rateHintLevel.value]} files saved to your disk`
)
</script>

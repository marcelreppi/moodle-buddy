<template>
  <div v-if="view === POPUP_VIEW.LOADING" class="p-3 space-y-2.5" aria-label="Loading">
    <div class="slate-skeleton h-8"></div>
    <div v-for="width in SKELETON_ROW_WIDTHS" :key="width" class="flex items-center gap-2">
      <div class="slate-skeleton size-4"></div>
      <div class="slate-skeleton h-3.5" :style="{ width }"></div>
    </div>
  </div>

  <div v-else-if="view === POPUP_VIEW.ERROR" class="flex flex-col items-center px-8 py-8">
    <ExclamationTriangleIcon class="size-8 text-ui-warning" />
    <div class="mt-2 text-[15px] font-semibold">Something went wrong</div>
    <p class="mt-1 text-center text-ui-muted">
      Moodle Buddy could not read this page. A short report helps to fix it for you and everyone on
      your Moodle.
    </p>
    <button class="slate-button slate-button-primary mt-4" @click="openContactPage">
      Report this problem
    </button>
  </div>

  <div v-else class="flex flex-col items-center px-8 py-7">
    <div class="flex gap-0.5 text-ui-warning">
      <StarIcon v-for="star in STAR_COUNT" :key="star" class="size-5" />
    </div>
    <div class="mt-2 text-[15px] font-semibold">{{ downloadedFilesText }}</div>
    <p class="mt-1 text-center text-ui-muted">
      If Moodle Buddy saves you time, a rating in the {{ storeName }} helps other students to find
      it.
    </p>
    <button class="slate-button slate-button-primary mt-4" @click="onRateClick">
      Rate Moodle Buddy
    </button>
    <button class="mt-2 text-[12px] slate-link" @click="onAvoidRateClick">Not now</button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import { ExclamationTriangleIcon, StarIcon } from "@heroicons/vue/20/solid"
import { isFirefox } from "@shared/helpers"
import useNavigation from "../../composables/useNavigation"
import useRating from "../../composables/useRating"
import { POPUP_VIEW, PopupView } from "../../core/usePopup"
import { rateHintLevel } from "../../state"

const STAR_COUNT = 5
const SKELETON_ROW_WIDTHS = ["62%", "48%", "71%", "55%", "40%"]

defineProps<{ view: PopupView }>()

const { openContactPage } = useNavigation()
const { rateHintLevels, onRateClick, onAvoidRateClick } = useRating()

const storeName = isFirefox ? "Firefox Add-on Store" : "Chrome Web Store"
const downloadedFilesText = computed(
  () => `More than ${rateHintLevels[rateHintLevel.value]} files downloaded`
)
</script>

<template>
  <div class="px-4 pb-2">
    <div v-if="view === POPUP_VIEW.LOADING" class="focus-card p-6 space-y-4" aria-label="Loading">
      <div class="focus-skeleton h-3 w-1/3"></div>
      <div class="focus-skeleton h-11 w-1/2"></div>
      <div class="focus-skeleton h-4 w-2/3"></div>
      <div class="focus-skeleton h-11 rounded-full"></div>
    </div>

    <div
      v-else-if="view === POPUP_VIEW.ERROR"
      class="focus-card focus-screen flex flex-col items-center p-6 text-center"
    >
      <div class="flex items-center justify-center size-14 rounded-full bg-ui-warning-soft">
        <ExclamationTriangleIcon class="size-7 text-ui-warning" />
      </div>
      <div class="focus-title mt-4">Something went wrong</div>
      <p class="mt-1.5 text-ui-muted">
        Moodle Buddy could not read this page. A short report helps to fix it for you and everyone
        on your Moodle.
      </p>
      <button class="focus-button focus-button-primary mt-5" @click="openContactPage">
        Report this problem
      </button>
    </div>

    <div v-else class="focus-card focus-screen flex flex-col items-center p-6 text-center">
      <div class="flex gap-1 text-ui-warning">
        <StarIcon v-for="star in STAR_COUNT" :key="star" class="size-7" />
      </div>
      <div class="focus-numeral mt-4">{{ downloadedFileCount }}+</div>
      <div class="mt-1 font-semibold">files downloaded with Moodle Buddy</div>
      <p class="mt-1.5 text-ui-muted">
        If it saves you time, a rating in the {{ storeName }} helps other students to find it.
      </p>
      <button class="focus-button focus-button-primary mt-5" @click="onRateClick">
        Rate Moodle Buddy
      </button>
      <button class="focus-text-button mt-3" @click="onAvoidRateClick">Not now</button>
    </div>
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

defineProps<{ view: PopupView }>()

const { openContactPage } = useNavigation()
const { rateHintLevels, onRateClick, onAvoidRateClick } = useRating()

const storeName = isFirefox ? "Firefox Add-on Store" : "Chrome Web Store"
const downloadedFileCount = computed(() => rateHintLevels[rateHintLevel.value])
</script>

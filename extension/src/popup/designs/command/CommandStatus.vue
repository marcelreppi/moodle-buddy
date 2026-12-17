<template>
  <div v-if="view === POPUP_VIEW.LOADING" class="cmd-screen" aria-label="Loading">
    <div class="cmd-mono text-ui-muted">
      connecting to this page
      <span class="cmd-caret"></span>
    </div>
    <div class="mt-4 space-y-3">
      <div
        v-for="width in SKELETON_ROW_WIDTHS"
        :key="width"
        class="cmd-skeleton"
        :style="{ width }"
      ></div>
    </div>
  </div>

  <div v-else-if="view === POPUP_VIEW.ERROR" class="cmd-screen">
    <div class="cmd-mono text-ui-danger">✗ error: page could not be read</div>
    <div class="mt-2 text-[14px] font-semibold">Something went wrong</div>
    <p class="mt-0.5 text-ui-muted">
      A short report helps to fix this for you and everyone on your Moodle.
    </p>
    <button class="cmd-primary w-full mt-3" type="button" @click="openContactPage">
      <kbd class="cmd-kbd cmd-mono">{{ KEY_LABEL.ENTER }}</kbd>
      Report this problem
    </button>
  </div>

  <div v-else class="cmd-screen">
    <div class="cmd-mono text-ui-warning">★★★★★ {{ downloadedFilesText }}</div>
    <div class="mt-2 text-[14px] font-semibold">Enjoying Moodle Buddy?</div>
    <p class="mt-0.5 text-ui-muted">
      A rating in the {{ storeName }} helps other students to find it.
    </p>
    <button class="cmd-primary w-full mt-3" type="button" @click="onRateClick">
      <kbd class="cmd-kbd cmd-mono">{{ KEY_LABEL.ENTER }}</kbd>
      Rate Moodle Buddy
    </button>
    <div class="cmd-hints mt-2">
      <command-key :keys="KEY_LABEL.ESCAPE" label="not now" @click="onAvoidRateClick" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import { isFirefox } from "@shared/helpers"
import useNavigation from "../../composables/useNavigation"
import useRating from "../../composables/useRating"
import { POPUP_VIEW, PopupView } from "../../core/usePopup"
import { rateHintLevel } from "../../state"
import CommandKey from "./CommandKey.vue"
import { KEY, KEY_LABEL, KeyBindings, useKeyBindings } from "./keys"

const SKELETON_ROW_WIDTHS = ["58%", "44%", "67%", "51%"]

const props = defineProps<{ view: PopupView }>()

const { openContactPage } = useNavigation()
const { rateHintLevels, onRateClick, onAvoidRateClick } = useRating()

const storeName = isFirefox ? "Firefox Add-on Store" : "Chrome Web Store"
const downloadedFilesText = computed(
  () => `${rateHintLevels[rateHintLevel.value]}+ files downloaded`
)

const errorBindings: KeyBindings = {
  [KEY.ENTER]: openContactPage,
}
const ratingBindings: KeyBindings = {
  [KEY.ENTER]: onRateClick,
  [KEY.ESCAPE]: onAvoidRateClick,
}
const NO_BINDINGS: KeyBindings = {}

useKeyBindings(() => {
  if (props.view === POPUP_VIEW.ERROR) return errorBindings
  if (props.view === POPUP_VIEW.RATING) return ratingBindings
  return NO_BINDINGS
})
</script>

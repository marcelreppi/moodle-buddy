<template>
  <div class="focus-scroll focus-screen px-4 pb-2 space-y-3">
    <div class="focus-card p-6">
      <template v-if="hasUpdates">
        <div class="focus-eyebrow">From the background scan</div>
        <div class="flex items-baseline gap-2 mt-2">
          <span class="focus-numeral text-ui-accent-text">{{ nUpdates }}</span>
          <span class="focus-numeral-word">{{ updatesWord }}</span>
        </div>
        <div class="mt-1 text-ui-muted">are waiting in your courses</div>
      </template>
      <template v-else>
        <div class="focus-title">This is not a Moodle page</div>
        <div class="mt-1 text-ui-muted">{{ hintText }}</div>
      </template>

      <button
        v-if="knowsMoodle"
        class="focus-button focus-button-primary mt-5"
        @click="onOpenMoodle"
      >
        <ArrowTopRightOnSquareIcon class="size-5" />
        Open my Moodle
      </button>
    </div>

    <div class="focus-card px-5 py-4">
      <div class="font-semibold">Moodle Buddy works on</div>
      <ul class="mt-2 space-y-1.5 text-[14px]">
        <li v-for="page in SUPPORTED_PAGES" :key="page" class="flex items-center gap-2.5">
          <CheckCircleIcon class="size-5 shrink-0 text-ui-success" />
          {{ page }}
        </li>
      </ul>
      <button class="focus-text-button mt-3 underline" @click="openInfoPage">
        All supported pages
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import { ArrowTopRightOnSquareIcon, CheckCircleIcon } from "@heroicons/vue/20/solid"
import useNavigation from "../../composables/useNavigation"
import { nUpdates, options } from "../../state"

const SUPPORTED_PAGES = [
  "Your dashboard with all courses",
  "A course or a course section",
  "An activity, like an assignment or folder",
  "A lecture video page",
]
const KNOWN_MOODLE_HINT = "Jump to your Moodle and Moodle Buddy takes it from there."
const UNKNOWN_MOODLE_HINT =
  "Open your Moodle once while you are logged in. Moodle Buddy remembers it, so you can jump there from here."

const { openMoodlePage, openInfoPage } = useNavigation()

const hasUpdates = computed(() => nUpdates.value > 0)
const updatesWord = computed(() => (nUpdates.value === 1 ? "update" : "updates"))
const knowsMoodle = computed(() => (options.value?.defaultMoodleURL ?? "") !== "")
const hintText = computed(() => (knowsMoodle.value ? KNOWN_MOODLE_HINT : UNKNOWN_MOODLE_HINT))

function onOpenMoodle() {
  nUpdates.value = 0
  openMoodlePage()
}
</script>

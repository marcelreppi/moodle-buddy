<template>
  <div class="p-3 space-y-3">
    <div v-if="hasUpdates" class="flex items-center gap-2.5 p-3 rounded-lg bg-ui-accent-soft">
      <BellAlertIcon class="size-5 text-ui-accent-text" />
      <div class="flex-1">
        <div class="font-semibold">{{ updatesText }}</div>
        <div class="text-[12px] text-ui-muted">Found by the background scan of your courses</div>
      </div>
    </div>

    <button
      v-if="knowsMoodle"
      class="slate-button slate-button-primary w-full"
      @click="onOpenMoodle"
    >
      <ArrowTopRightOnSquareIcon class="size-4" />
      Open my Moodle
    </button>

    <div class="p-3 rounded-lg border border-ui-border bg-ui-surface">
      <div class="font-semibold">Nothing to do on this page</div>
      <p class="mt-0.5 text-ui-muted">Moodle Buddy works when you are logged in and on:</p>
      <ul class="mt-2 space-y-1">
        <li v-for="page in SUPPORTED_PAGES" :key="page" class="flex items-center gap-2">
          <CheckIcon class="size-3.5 text-ui-success" />
          {{ page }}
        </li>
      </ul>
      <p v-if="!knowsMoodle" class="mt-2 text-[12px] text-ui-muted">
        Open your Moodle once and Moodle Buddy remembers it, so you can jump there from here.
      </p>
      <button class="mt-2 text-[12px] slate-link underline" @click="openInfoPage">
        All supported pages
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import { ArrowTopRightOnSquareIcon, BellAlertIcon, CheckIcon } from "@heroicons/vue/20/solid"
import useNavigation from "../../composables/useNavigation"
import { pluralize } from "../../core/progress"
import { nUpdates, options } from "../../state"

const SUPPORTED_PAGES = [
  "Your dashboard with all courses",
  "A course or a course section",
  "An activity, like an assignment or folder",
  "A lecture video page",
]

const { openMoodlePage, openInfoPage } = useNavigation()

const hasUpdates = computed(() => nUpdates.value > 0)
const knowsMoodle = computed(() => (options.value?.defaultMoodleURL ?? "") !== "")
const updatesText = computed(() => `${pluralize(nUpdates.value, "update")} in your courses`)

function onOpenMoodle() {
  nUpdates.value = 0
  openMoodlePage()
}
</script>

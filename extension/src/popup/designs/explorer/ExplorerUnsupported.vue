<template>
  <div v-if="hasUpdates" class="ex-strip flex items-center gap-2">
    <BellAlertIcon class="size-4 shrink-0 text-ui-accent-text" />
    <div class="flex-1">
      <div class="font-semibold">{{ updatesText }}</div>
      <div class="text-[11.5px] text-ui-muted">Found by the background scan</div>
    </div>
  </div>

  <explorer-empty
    :icon="FolderOpenIcon"
    title="No Moodle files on this page"
    text="Moodle Buddy opens its file tree when you are logged in to Moodle and on one of these pages:"
  >
    <ul class="inline-block text-left">
      <li v-for="page in SUPPORTED_PAGES" :key="page" class="flex items-center gap-1.5 py-[1px]">
        <FolderIcon class="size-3.5 text-ui-subtle" />
        {{ page }}
      </li>
    </ul>
    <div class="mt-3.5">
      <button v-if="knowsMoodle" class="ex-button ex-button-primary" @click="onOpenMoodle">
        <ArrowTopRightOnSquareIcon class="size-3.5" />
        Open my Moodle
      </button>
      <p v-else class="text-[11.5px] text-ui-subtle">
        Open your Moodle once and Moodle Buddy remembers it, so you can jump there from here.
      </p>
    </div>
    <div class="mt-2">
      <button class="text-[11.5px] text-ui-subtle underline ex-link" @click="openInfoPage">
        All supported pages
      </button>
    </div>
  </explorer-empty>
</template>

<script setup lang="ts">
import { computed } from "vue"
import { ArrowTopRightOnSquareIcon, BellAlertIcon, FolderIcon } from "@heroicons/vue/16/solid"
import { FolderOpenIcon } from "@heroicons/vue/20/solid"
import useNavigation from "../../composables/useNavigation"
import { pluralize } from "../../core/progress"
import { nUpdates, options } from "../../state"
import ExplorerEmpty from "./ExplorerEmpty.vue"

const SUPPORTED_PAGES = [
  "Dashboard with all your courses",
  "Course or course section",
  "Activity, like an assignment or folder",
  "Lecture video page",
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

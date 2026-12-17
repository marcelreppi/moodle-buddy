<template>
  <div class="cmd-screen">
    <div class="cmd-mono text-ui-subtle">not a Moodle page</div>

    <div v-if="hasUpdates" class="flex items-center gap-2 mt-2 text-[14px] font-semibold">
      <span class="cmd-dot"></span>
      {{ updatesText }}
    </div>
    <div v-else class="mt-2 text-[14px] font-semibold">Nothing to do on this page</div>
    <p v-if="hasUpdates" class="mt-0.5 text-ui-muted">Found by the background scan.</p>

    <button
      v-if="knowsMoodle"
      class="cmd-primary w-full mt-3"
      type="button"
      :aria-keyshortcuts="KEY.ENTER"
      @click="onOpenMoodle"
    >
      <kbd class="cmd-kbd cmd-mono">{{ KEY_LABEL.ENTER }}</kbd>
      Open my Moodle
    </button>
    <p v-else class="mt-1 text-ui-muted">
      Open your Moodle once and Moodle Buddy remembers it, so you can jump there from here.
    </p>

    <div class="mt-4 cmd-mono text-ui-subtle">works when you are logged in and on</div>
    <ul class="mt-1 space-y-0.5">
      <li v-for="page in SUPPORTED_PAGES" :key="page" class="flex items-center gap-2">
        <span class="cmd-mono text-ui-success">✓</span>
        {{ page }}
      </li>
    </ul>
    <button class="mt-2 cmd-text-button cmd-mono" type="button" @click="openInfoPage">
      all supported pages →
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import useNavigation from "../../composables/useNavigation"
import { pluralize } from "../../core/progress"
import { nUpdates, options } from "../../state"
import { KEY, KEY_LABEL, KeyBindings, useKeyBindings } from "./keys"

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

function onOpenMoodle(): boolean {
  if (!knowsMoodle.value) return false

  nUpdates.value = 0
  openMoodlePage()
  return true
}

const bindings: KeyBindings = {
  [KEY.ENTER]: onOpenMoodle,
}

useKeyBindings(() => bindings)
</script>

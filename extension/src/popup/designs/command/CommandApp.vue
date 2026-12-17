<template>
  <div class="cmd">
    <header class="cmd-titlebar">
      <img class="size-4 rounded-[3px]" src="../../../icons/48.png" alt="" />
      <div class="flex-1 min-w-0 font-semibold truncate" :title="title">{{ title }}</div>
      <nav class="flex items-center gap-2.5 cmd-mono">
        <button class="cmd-titlebar-link" type="button" @click="openContactPage">bug?</button>
        <button class="cmd-titlebar-link" type="button" @click="onRateClick">rate</button>
        <button class="cmd-titlebar-link" type="button" @click="openDonatePage">donate</button>
        <button class="cmd-titlebar-link" type="button" @click="openInfoPage">help</button>
      </nav>
      <div class="flex items-center">
        <button class="cmd-icon-button" type="button" :title="themeLabel" @click="cycleTheme">
          <component :is="themeIcon" class="size-3.5" />
        </button>
        <button class="cmd-icon-button" type="button" title="Options" @click="openOptionsPage">
          <Cog6ToothIcon class="size-3.5" />
        </button>
      </div>
    </header>

    <main class="flex flex-col flex-1 min-h-0">
      <command-status v-if="isStatusView" :view="view" />
      <command-dashboard v-else-if="view === POPUP_VIEW.DASHBOARD" />
      <command-resource-page
        v-else-if="view === POPUP_VIEW.COURSE"
        :kind="RESOURCE_PAGE_KIND.COURSE"
        @title="setTitle"
      />
      <command-resource-page
        v-else-if="view === POPUP_VIEW.VIDEOSERVICE"
        :kind="RESOURCE_PAGE_KIND.VIDEOSERVICE"
        @title="setTitle"
      />
      <command-unsupported v-else />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue"
import { Cog6ToothIcon, ComputerDesktopIcon, MoonIcon, SunIcon } from "@heroicons/vue/16/solid"
import type { PopupTheme } from "@types"
import useNavigation from "../../composables/useNavigation"
import useRating from "../../composables/useRating"
import { POPUP_VIEW, PopupView, usePopup } from "../../core/usePopup"
import { RESOURCE_PAGE_KIND } from "../../core/useResourcePage"
import { useTheme } from "../../core/useTheme"
import CommandDashboard from "./CommandDashboard.vue"
import CommandResourcePage from "./CommandResourcePage.vue"
import CommandStatus from "./CommandStatus.vue"
import CommandUnsupported from "./CommandUnsupported.vue"
import "./command.css"

const APP_NAME = "Moodle Buddy"
const VIEW_TITLES: Partial<Record<PopupView, string>> = {
  DASHBOARD: "Your courses",
}
const STATUS_VIEWS: PopupView[] = [POPUP_VIEW.LOADING, POPUP_VIEW.ERROR, POPUP_VIEW.RATING]
const THEME_ICONS: Record<PopupTheme, unknown> = {
  system: ComputerDesktopIcon,
  light: SunIcon,
  dark: MoonIcon,
}

const { view } = usePopup()
const { theme, themeLabel, cycleTheme } = useTheme()
const { openContactPage, openDonatePage, openInfoPage, openOptionsPage } = useNavigation()
const { onRateClick } = useRating()

const pageTitle = ref("")
const isStatusView = computed(() => STATUS_VIEWS.includes(view.value))
const isResourceView = computed(
  () => view.value === POPUP_VIEW.COURSE || view.value === POPUP_VIEW.VIDEOSERVICE
)
const title = computed(() => {
  if (isResourceView.value && pageTitle.value !== "") return pageTitle.value
  return VIEW_TITLES[view.value] ?? APP_NAME
})
const themeIcon = computed(() => THEME_ICONS[theme.value])

function setTitle(newTitle: string) {
  pageTitle.value = newTitle
}
</script>

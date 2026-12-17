<template>
  <div class="focus">
    <header class="flex items-center shrink-0 gap-2.5 pl-4 pr-2 h-[52px]">
      <img class="w-6 h-6 rounded-md" src="../../../icons/48.png" alt="" />
      <div class="flex-1 min-w-0 font-semibold truncate" :title="title">{{ title }}</div>
      <button
        class="focus-icon-button"
        :title="themeLabel"
        :aria-label="themeLabel"
        @click="cycleTheme"
      >
        <component :is="themeIcon" class="size-5" />
      </button>
      <button
        class="focus-icon-button"
        title="Options"
        aria-label="Options"
        @click="openOptionsPage"
      >
        <Cog6ToothIcon class="size-5" />
      </button>
    </header>

    <main class="flex flex-col flex-1 min-h-0">
      <focus-status v-if="isStatusView" :view="view" />
      <focus-dashboard v-else-if="view === POPUP_VIEW.DASHBOARD" />
      <focus-resource-page
        v-else-if="view === POPUP_VIEW.COURSE"
        :kind="RESOURCE_PAGE_KIND.COURSE"
        @title="setTitle"
      />
      <focus-resource-page
        v-else-if="view === POPUP_VIEW.VIDEOSERVICE"
        :kind="RESOURCE_PAGE_KIND.VIDEOSERVICE"
        @title="setTitle"
      />
      <focus-unsupported v-else />
    </main>

    <footer class="flex items-center justify-center shrink-0 gap-4 h-10 text-[13px]">
      <button class="focus-footer-link" @click="openContactPage">Report a bug</button>
      <button class="focus-footer-link" @click="onRateClick">Rate</button>
      <button class="focus-footer-link" @click="openDonatePage">Donate</button>
      <button class="focus-footer-link" @click="openInfoPage">Help</button>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue"
import { Cog6ToothIcon, ComputerDesktopIcon, MoonIcon, SunIcon } from "@heroicons/vue/20/solid"
import type { PopupTheme } from "@types"
import useNavigation from "../../composables/useNavigation"
import useRating from "../../composables/useRating"
import { POPUP_VIEW, PopupView, usePopup } from "../../core/usePopup"
import { RESOURCE_PAGE_KIND } from "../../core/useResourcePage"
import { useTheme } from "../../core/useTheme"
import FocusDashboard from "./FocusDashboard.vue"
import FocusResourcePage from "./FocusResourcePage.vue"
import FocusStatus from "./FocusStatus.vue"
import FocusUnsupported from "./FocusUnsupported.vue"
import "./focus.css"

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

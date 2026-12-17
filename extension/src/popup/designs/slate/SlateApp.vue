<template>
  <div class="slate flex flex-col">
    <header
      class="flex items-center shrink-0 gap-2 px-3 h-11 border-b border-ui-border bg-ui-surface"
    >
      <img class="w-5 h-5 rounded-[3px]" src="../../../icons/48.png" alt="" />
      <div class="flex-1 min-w-0 font-semibold truncate" :title="title">{{ title }}</div>
      <button class="slate-icon-button" :title="themeLabel" @click="cycleTheme">
        <component :is="themeIcon" class="size-4" />
      </button>
      <button class="slate-icon-button" title="Options" @click="openOptionsPage">
        <Cog6ToothIcon class="size-4" />
      </button>
    </header>

    <main class="flex flex-col flex-1 min-h-0">
      <slate-status v-if="isStatusView" :view="view" />
      <slate-dashboard v-else-if="view === POPUP_VIEW.DASHBOARD" />
      <slate-resource-page
        v-else-if="view === POPUP_VIEW.COURSE"
        :kind="RESOURCE_PAGE_KIND.COURSE"
        @title="setTitle"
      />
      <slate-resource-page
        v-else-if="view === POPUP_VIEW.VIDEOSERVICE"
        :kind="RESOURCE_PAGE_KIND.VIDEOSERVICE"
        @title="setTitle"
      />
      <slate-unsupported v-else />
    </main>

    <footer
      class="flex items-center shrink-0 gap-3 px-3 h-8 text-[11.5px] border-t border-ui-border text-ui-subtle"
    >
      <span class="slate-link" @click="openContactPage">Report a bug</span>
      <span class="slate-link" @click="onRateClick">Rate</span>
      <span class="slate-link" @click="openDonatePage">Donate</span>
      <span class="flex-1"></span>
      <span class="slate-link" @click="openInfoPage">Help</span>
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
import SlateDashboard from "./SlateDashboard.vue"
import SlateResourcePage from "./SlateResourcePage.vue"
import SlateStatus from "./SlateStatus.vue"
import SlateUnsupported from "./SlateUnsupported.vue"
import "./slate.css"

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

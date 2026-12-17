<template>
  <div class="explorer">
    <header class="ex-titlebar">
      <img class="size-[18px] rounded-[3px]" src="../../../icons/48.png" alt="" />
      <span class="font-semibold">Moodle Buddy</span>
      <span class="flex-1 min-w-0 truncate text-ui-subtle">{{ viewLabel }}</span>
      <button class="ex-tool" :title="themeLabel" @click="cycleTheme">
        <component :is="themeIcon" class="size-4" />
      </button>
      <button class="ex-tool" title="Options" @click="openOptionsPage">
        <Cog6ToothIcon class="size-4" />
      </button>
    </header>

    <main class="flex flex-col flex-1 min-h-0">
      <explorer-status v-if="isStatusView" :view="view" />
      <explorer-dashboard v-else-if="view === POPUP_VIEW.DASHBOARD" />
      <explorer-resource-page
        v-else-if="view === POPUP_VIEW.COURSE"
        :kind="RESOURCE_PAGE_KIND.COURSE"
      />
      <explorer-resource-page
        v-else-if="view === POPUP_VIEW.VIDEOSERVICE"
        :kind="RESOURCE_PAGE_KIND.VIDEOSERVICE"
      />
      <explorer-unsupported v-else />
    </main>

    <footer class="ex-footer">
      <span class="ex-link" @click="openContactPage">Report a bug</span>
      <span class="ex-link" @click="onRateClick">Rate</span>
      <span class="ex-link" @click="openDonatePage">Donate</span>
      <span class="flex-1"></span>
      <span class="ex-link" @click="openInfoPage">Help</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import { Cog6ToothIcon, ComputerDesktopIcon, MoonIcon, SunIcon } from "@heroicons/vue/16/solid"
import type { PopupTheme } from "@types"
import useNavigation from "../../composables/useNavigation"
import useRating from "../../composables/useRating"
import { POPUP_VIEW, PopupView, usePopup } from "../../core/usePopup"
import { RESOURCE_PAGE_KIND } from "../../core/useResourcePage"
import { useTheme } from "../../core/useTheme"
import ExplorerDashboard from "./ExplorerDashboard.vue"
import ExplorerResourcePage from "./ExplorerResourcePage.vue"
import ExplorerStatus from "./ExplorerStatus.vue"
import ExplorerUnsupported from "./ExplorerUnsupported.vue"
import "./explorer.css"

const VIEW_LABELS: Partial<Record<PopupView, string>> = {
  DASHBOARD: "— all courses",
  COURSE: "— this course",
  VIDEOSERVICE: "— videos",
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

const isStatusView = computed(() => STATUS_VIEWS.includes(view.value))
const viewLabel = computed(() => VIEW_LABELS[view.value] ?? "")
const themeIcon = computed(() => THEME_ICONS[theme.value])
</script>

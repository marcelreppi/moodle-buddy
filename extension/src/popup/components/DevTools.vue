<template>
  <div class="p-2 space-y-2 text-sm border-2 border-mb-red">
    <div class="text-center">Dev Tools</div>
    <dev-tools-status />
    <div class="flex flex-wrap gap-2">
      <button class="btn btn-xs btn-primary" @click="send(COMMANDS.BACKGROUND_SCAN)">
        BG Scan
      </button>
      <button class="btn btn-xs btn-primary" @click="send(COMMANDS.DEV_CLEAR_SEEN_RESOURCES)">
        Make all resources appear as new
      </button>
      <button class="btn btn-xs btn-primary" @click="send(COMMANDS.CLEAR_COURSE_DATA)">
        Clear courses
      </button>
      <button class="btn btn-xs btn-primary" @click="send(COMMANDS.RESET_STORAGE)">
        Reset storage
      </button>
      <button class="btn btn-xs btn-primary" @click="openUpdatePage">Open update page</button>
    </div>
    <dev-tools-log />
  </div>
</template>

<script setup lang="ts">
import type { Message } from "@types"
import { COMMANDS } from "@shared/constants"
import DevToolsLog from "./DevToolsLog.vue"
import DevToolsStatus from "./DevToolsStatus.vue"

const UPDATE_PAGE_URL = "/pages/update/update.html"

function send(command: Message["command"]) {
  chrome.runtime.sendMessage({ command } satisfies Message)
}

function openUpdatePage() {
  chrome.tabs.create({ url: UPDATE_PAGE_URL })
}
</script>

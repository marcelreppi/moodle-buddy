import { defineAsyncComponent, type Component } from "vue"
import { DesignId } from "./meta"

// Run when it is shown, so that a design which is not in use costs no start-up time. All of them
// stay in the one bundle of the popup, see output.asyncChunks in webpack.config.js.
export const DESIGN_COMPONENTS: Record<DesignId, Component> = {
  classic: defineAsyncComponent(() => import("../App.vue")),
  slate: defineAsyncComponent(() => import("./slate/SlateApp.vue")),
  focus: defineAsyncComponent(() => import("./focus/FocusApp.vue")),
  command: defineAsyncComponent(() => import("./command/CommandApp.vue")),
  explorer: defineAsyncComponent(() => import("./explorer/ExplorerApp.vue")),
}

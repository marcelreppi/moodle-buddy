import { createApp, Plugin } from "vue"
import VueTippy, { setDefaultProps } from "vue-tippy"

import PopupRoot from "./PopupRoot.vue"

import "./index.css"
import "./designs/accents.css"
import "tippy.js/dist/tippy.css"

const app = createApp(PopupRoot)

app.use(VueTippy)
setDefaultProps({
  delay: 500,
})

app.mount("#app")

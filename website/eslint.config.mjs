// @ts-check
import withNuxt from "./.nuxt/eslint.config.mjs"

export default withNuxt({
  rules: {
    // Formatting is left to Prettier, which closes void elements like `<br />`.
    "vue/html-self-closing": "off",
  },
})

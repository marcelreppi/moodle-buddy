import tailwindcss from "@tailwindcss/vite"
import { defineNuxtConfig } from "nuxt/config"
import { DESCRIPTION, SITE_URL, TITLE } from "./constants"
import { TRACKER_CONFIG } from "./umami.config"

// Runs before the first paint so the matching store button can lead without a flash.
const DETECT_BROWSER_SCRIPT =
  "document.documentElement.dataset.browser=/Firefox\\//.test(navigator.userAgent)?'firefox':'chrome'"

// Apply the saved preference before the stylesheet paints the page.
const THEME_SCRIPT = `{
  let theme
  try { theme = localStorage.getItem("mb-theme") } catch {}
  document.documentElement.dataset.theme = theme === "light" || theme === "dark"
    ? theme : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}`

export default defineNuxtConfig({
  compatibilityDate: "2026-12-01",
  modules: ["@nuxt/eslint"],
  devtools: { enabled: false },
  app: {
    head: {
      title: TITLE,
      htmlAttrs: {
        lang: "en",
      },
      link: [
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
        { rel: "icon", type: "image/png", sizes: "32x32", href: "/mb.png" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      ],
      meta: [
        { charset: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { name: "format-detection", content: "telephone=no" },
        { name: "description", content: DESCRIPTION },
        { name: "color-scheme", content: "light dark" },
        // Open Graph
        { property: "og:type", content: "website" },
        { property: "og:title", content: TITLE },
        { property: "og:description", content: DESCRIPTION },
        { property: "og:site_name", content: "Moodle Buddy" },
        { property: "og:url", content: SITE_URL },
        { property: "og:image", content: `${SITE_URL}/og.png` },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        {
          property: "og:image:alt",
          content: "Moodle Buddy: every Moodle file, one click. Browser extension popup preview.",
        },
        // Twitter
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:creator", content: "@marcelreppi" },
      ],
      script: [
        { innerHTML: DETECT_BROWSER_SCRIPT },
        { innerHTML: THEME_SCRIPT },
        {
          src: TRACKER_CONFIG.scriptSrc,
          async: true,
          defer: true,
          "data-website-id": TRACKER_CONFIG.websiteId,
          "data-domains": TRACKER_CONFIG.domain,
        },
      ],
    },
  },
  css: ["~/assets/css/main.css"],
  vite: {
    plugins: [tailwindcss()],
  },
  nitro: {
    prerender: {
      routes: ["/", "/install", "/uninstall", "/privacy"],
    },
  },
})

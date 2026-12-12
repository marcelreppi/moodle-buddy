<template>
  <button
    type="button"
    class="text-muted hover:text-ink hover:bg-sunken grid size-10 place-items-center rounded-lg"
    :aria-label="label"
    :title="label"
    @click="toggle"
  >
    <AppIcon :name="dark ? 'sun' : 'moon'" class="size-5" />
  </button>
</template>

<script setup lang="ts">
const dark = ref(false)
const label = computed(() => (dark.value ? "Switch to light mode" : "Switch to dark mode"))

useHead(() => ({
  meta: [{ name: "theme-color", content: dark.value ? "#131112" : "#fbfaf8" }],
}))

onMounted(() => {
  dark.value = document.documentElement.dataset.theme === "dark"
})

function toggle() {
  dark.value = !dark.value
  const theme = dark.value ? "dark" : "light"
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem("mb-theme", theme)
  } catch {
    // The toggle still works when storage is disabled.
  }
}
</script>

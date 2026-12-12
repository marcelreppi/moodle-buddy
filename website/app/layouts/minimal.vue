<template>
  <div class="flex min-h-dvh flex-col">
    <SiteHeader minimal />
    <main class="flex-1">
      <slot />
    </main>
    <SiteFooter minimal />
  </div>
</template>

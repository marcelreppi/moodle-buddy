<template>
  <dl class="mt-7 space-y-5">
    <div v-for="point in points" :key="point.title" class="flex items-start gap-3.5">
      <AppIcon :name="point.icon" class="text-accent mt-0.5 size-5 shrink-0" />
      <div>
        <dt class="font-display text-[1.05rem] leading-tight font-extrabold">{{ point.title }}</dt>
        <dd class="text-muted mt-1 text-[0.95rem] leading-snug">{{ point.text }}</dd>
      </div>
    </div>
  </dl>
</template>

<script setup lang="ts">
defineProps<{
  /** Short points below the text of a feature card. */
  points: { icon: IconName; title: string; text: string }[]
}>()
</script>

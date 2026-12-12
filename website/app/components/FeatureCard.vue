<template>
  <article class="card" :class="{ 'card--wide': wide }">
    <div class="card-text">
      <div class="flex items-center gap-3.5 md:block">
        <span class="bg-sunken text-accent grid size-10 shrink-0 place-items-center rounded-lg">
          <AppIcon :name="icon" class="size-5" />
        </span>
        <h3
          class="text-[1.25rem] leading-tight font-extrabold tracking-[-0.02em] md:mt-5 md:text-[1.4rem]"
        >
          {{ title }}
        </h3>
      </div>
      <p class="text-muted mt-2.5 text-base">
        <slot name="text" />
      </p>
      <slot name="extra" />
    </div>
    <div class="card-visual">
      <slot />
    </div>
  </article>
</template>

<script setup lang="ts">
defineProps<{
  title: string
  icon: IconName
  /** Puts the text next to the visual on large screens instead of above it. */
  wide?: boolean
}>()
</script>

<style scoped>
.card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: var(--surface);
}

.card-text {
  flex: 1;
  padding: 1.4rem 1.4rem 1.5rem;
}

/* A window onto the product: the visual is cropped by the edges of this panel. */
.card-visual {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  height: 15.5rem;
  padding: 1.5rem 1.25rem 0;
  overflow: hidden;
  border-top: 1px solid var(--line);
  background: var(--sunken);
  --mock-size: 12px;
}

.card-visual :deep(.mb-popup) {
  flex: none;
  border: 1px solid rgb(0 0 0 / 0.12);
  border-radius: 10px;
  box-shadow: 0 18px 40px -16px hsl(var(--shadow-color) / 0.45);
}

/* On phones only the wide card keeps its visual, to keep the page short. */
@media (max-width: 47.99rem) {
  .card:not(.card--wide) .card-visual {
    display: none;
  }
}

@media (min-width: 48rem) {
  .card-text {
    padding: 1.75rem 1.75rem 2rem;
  }
}

/* The wide card shows its visual in full instead of cropping it. */
.card--wide .card-visual {
  height: auto;
  padding: 1.5rem 1.25rem;
}

@media (min-width: 26rem) {
  .card-visual {
    --mock-size: 13px;
  }
}

@media (min-width: 64rem) {
  .card--wide {
    flex-direction: row;
  }

  .card--wide .card-text {
    align-self: center;
    padding: 2.5rem;
  }

  .card--wide .card-visual {
    flex: none;
    align-items: center;
    width: 54%;
    height: auto;
    padding: 2.25rem;
    border-top: 0;
    border-left: 1px solid var(--line);
    --mock-size: 13.5px;
  }
}
</style>

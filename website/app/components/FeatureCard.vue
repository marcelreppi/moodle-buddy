<template>
  <article class="card" :class="{ 'card--wide': wide, 'card--flip': flip }">
    <div class="card-text">
      <span class="bg-sunken text-accent grid size-10 place-items-center rounded-lg">
        <AppIcon :name="icon" class="size-5" />
      </span>
      <h3 class="mt-5 text-[1.4rem] leading-tight font-extrabold tracking-[-0.02em]">
        {{ title }}
      </h3>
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
  /** Puts the visual of a wide card on the left. */
  flip?: boolean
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
  padding: 1.75rem 1.75rem 2rem;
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

  .card--wide.card--flip {
    flex-direction: row-reverse;
  }

  .card--wide.card--flip .card-visual {
    border-right: 1px solid var(--line);
    border-left: 0;
  }
}
</style>

<template>
  <div class="toolbar" role="img" :aria-label="label">
    <span class="toolbar-url">{{ url }}</span>
    <span class="toolbar-button" :data-highlight="highlight ? '' : undefined">
      <BrandLogo />
      <span v-if="badge" class="toolbar-badge">{{ badge }}</span>
    </span>
    <span class="toolbar-dots">
      <i />
      <i />
      <i />
    </span>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  /** Describes the graphic for screen readers. */
  label: string
  /** Text in the address bar. */
  url?: string
  /** Number on the badge of the Moodle Buddy icon. */
  badge?: string
  /** Draws a ring around the Moodle Buddy icon. */
  highlight?: boolean
}>()
</script>

<style scoped>
/* The right end of a browser toolbar: address bar, Moodle Buddy icon and menu. */
.toolbar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  max-width: var(--toolbar-width, 19rem);
  padding: 0.75rem 0.9rem;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: 0 18px 40px -18px hsl(var(--shadow-color) / 0.35);
}

.toolbar-url {
  flex: 1;
  min-width: 0;
  height: 2rem;
  padding: 0 0.9rem;
  overflow: hidden;
  border-radius: 1rem;
  background: var(--sunken);
  color: var(--muted);
  font-family: var(--font-ui);
  font-size: 0.8125rem;
  line-height: 2rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.toolbar-button {
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 10px;
  background: var(--sunken);
}

.toolbar-button[data-highlight] {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.toolbar-button svg {
  width: 1.6rem;
  height: 1.6rem;
}

/* Browsers draw the badge of an extension over the lower right corner of its icon. */
.toolbar-badge {
  position: absolute;
  right: 0.1rem;
  bottom: 0.1rem;
  min-width: 1.15rem;
  padding: 0 0.25rem;
  border-radius: 4px;
  background: #555;
  color: #fff;
  font-family: var(--font-ui);
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.15rem;
  text-align: center;
}

.toolbar-dots {
  display: grid;
  gap: 3px;
  padding: 0 0.3rem;
}

.toolbar-dots i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--muted);
}
</style>

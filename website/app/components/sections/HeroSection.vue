<template>
  <section id="download" class="overflow-hidden">
    <div
      class="page-container grid grid-cols-[minmax(0,1fr)] items-center gap-x-10 gap-y-10 pt-5 pb-12 sm:pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:pt-14 lg:pb-20"
    >
      <div>
        <p class="audience">
          <AppIcon name="cap" class="size-[1.15rem] shrink-0" />
          Great for students and teachers
        </p>
        <h1
          class="mt-4 sm:mt-6 text-[clamp(2.75rem,12.5vw,4.5rem)] leading-[0.96] font-black tracking-[-0.04em]"
        >
          Every Moodle file.
          <span class="text-accent-display block">One click.</span>
        </h1>
        <div class="max-sm:flex max-sm:flex-col">
          <p class="text-muted mt-6 max-w-[30rem] text-lg sm:text-xl sm:leading-[1.55]">
            The browser extension that downloads all the files of a Moodle course at once and sends
            you a notification when something new has been added.
          </p>
          <StoreButtons class="mt-8" position="hero" />
          <p class="text-muted mt-4 text-sm">Free and open source.</p>
          <StoreRatings class="mt-5 max-sm:order-first sm:mt-8" />
        </div>
      </div>

      <div class="visual">
        <div class="stage" aria-hidden="true" />
        <MockBrowserFrame class="browser">
          <MockPopupCourse />
        </MockBrowserFrame>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Who the extension is for, as the first thing in the hero. */
.audience {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.5rem 0.95rem 0.5rem 0.8rem;
  border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 9%, transparent);
  color: var(--accent);
  font-family: var(--font-display);
  font-size: 0.9375rem;
  font-weight: 800;
  line-height: 1.2;
}

.visual {
  position: relative;
  padding: 1.25rem 1.25rem 1.75rem 0;
  --mock-size: 12px;
}

/* The logo's red square, scaled up as a stage for the product. */
.stage {
  position: absolute;
  top: 0;
  right: 0;
  width: 78%;
  aspect-ratio: 1;
  max-height: 100%;
  background: var(--color-brand);
}

.browser {
  position: relative;
  animation: rise 0.7s cubic-bezier(0.2, 0.7, 0.2, 1) both;
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
}

@media (min-width: 26rem) {
  .visual {
    --mock-size: 13px;
  }
}

@media (min-width: 64rem) {
  .visual {
    margin-right: -1.5rem;
    padding: 2.25rem 2.25rem 2.75rem 0;
    --mock-size: 12.5px;
  }
}

@media (min-width: 80rem) {
  .visual {
    --mock-size: 13.5px;
  }
}
</style>

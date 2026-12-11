<template>
  <section id="download" class="overflow-hidden">
    <div
      class="page-container grid grid-cols-[minmax(0,1fr)] items-center gap-x-10 gap-y-14 pt-12 pb-20 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:pt-20 lg:pb-28"
    >
      <div>
        <p class="eyebrow">Browser extension for Moodle</p>
        <h1
          class="mt-5 text-[clamp(2.75rem,12.5vw,4.5rem)] leading-[0.96] font-black tracking-[-0.04em]"
        >
          Every Moodle file.
          <span class="text-accent-display block">One click.</span>
        </h1>
        <p class="text-muted mt-6 max-w-[30rem] text-lg sm:text-xl sm:leading-[1.55]">
          Moodle Buddy downloads all the files of a course at once and shows you when something new
          has been uploaded. No more clicking through Moodle file by file.
        </p>
        <StoreButtons class="mt-8" position="hero" />
        <p class="text-muted mt-4 text-sm">Free and open source. No account needed.</p>
        <StoreRatings class="border-line mt-8 border-t pt-7" />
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

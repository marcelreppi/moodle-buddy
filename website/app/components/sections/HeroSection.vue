<template>
  <section id="download" class="overflow-hidden">
    <div
      class="page-container grid items-center gap-8 py-8 sm:py-12 md:grid-cols-2 lg:gap-14 lg:py-16"
    >
      <div class="min-w-0">
        <p class="text-accent flex items-center gap-2 text-sm font-bold">
          <AppIcon name="cap" class="size-5" />
          Great for students and teachers
        </p>
        <h1
          class="mt-4 text-[clamp(2.4rem,10vw,4.5rem)] leading-[1.02] font-black tracking-[-0.05em] md:text-[clamp(2.4rem,4.65vw,3.8rem)]"
        >
          Every Moodle file.
          <span class="text-accent-display block">One click.</span>
        </h1>
        <p class="text-muted mt-5 max-w-[28rem] text-lg leading-snug lg:text-xl">
          Download a whole course, sort files into folders and get a notification on the extension
          icon when something new appears.
        </p>
        <StoreButtons position="hero" class="mt-7" />
        <p class="text-muted mt-4 text-sm">Free and open source.</p>
        <ShareButton class="mt-3 sm:hidden" mobile />
      </div>
      <div class="visual">
        <MockBrowserFrame>
          <img
            width="800"
            height="688"
            class="w-[22rem] max-w-full"
            src="/product/course.png"
            alt="Moodle Buddy ready to download seven files and one folder."
          />
        </MockBrowserFrame>
      </div>
    </div>
  </section>
</template>

<style scoped>
.visual {
  min-width: 0;
  position: relative;
  isolation: isolate;
}
.visual::before {
  content: "";
  position: absolute;
  inset: -1.5rem -2rem -1.5rem 15%;
  border-radius: 2rem;
  z-index: -1;
  background: radial-gradient(
      color-mix(in srgb, var(--accent) 25%, transparent) 1px,
      transparent 1.4px
    )
    0 0 / 12px 12px;
}
@media (max-width: 63.99rem) {
  .visual {
    max-width: 19rem;
    margin-inline: auto;
  }
}
@media (max-width: 47.99rem) {
  .visual {
    max-width: 15rem;
  }
}
</style>

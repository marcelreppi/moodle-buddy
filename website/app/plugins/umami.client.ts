type Umami = {
  track: (eventName: string, eventData: Record<string, string>) => void
}

export default defineNuxtPlugin(() => {
  const { umami } = useAppConfig()
  const umamiReady = new Promise<Umami | undefined>((resolve) => {
    // When hydrating a prerendered route Nuxt temporarily removes the query string.
    // Start Umami's history listener only after Nuxt has restored the full URL.
    onNuxtReady(() => {
      const script = document.createElement("script")
      script.src = umami.scriptSrc
      script.dataset.websiteId = umami.websiteId
      if (umami.domain) script.dataset.domains = umami.domain
      script.onload = () => resolve((window as Window & { umami?: Umami }).umami)
      script.onerror = () => resolve(undefined)
      document.head.append(script)
    })
  })

  return { provide: { umamiReady } }
})

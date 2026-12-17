import { SITE_URL } from "~~/constants"

interface PageSeo {
  title: string
  description: string
  path: string
}

/** Search and link preview tags of a page that should show up in search engines. */
export function usePageSeo({ title, description, path }: PageSeo) {
  const url = `${SITE_URL}${path}`

  useSeoMeta({
    title,
    description,
    ogTitle: title,
    ogDescription: description,
    ogUrl: url,
  })
  useHead({ link: [{ rel: "canonical", href: url }] })
}

import { DOMAIN } from "./constants"

interface TrackerConfig {
  websiteId: string
  scriptSrc: string
  domain: string
}

const UMAMI_BASE_URL = "https://umami.marcelreppi.com"

const UMAMI_SCRIPT = `${UMAMI_BASE_URL}/script.js`

const DEV_CONFIG: TrackerConfig = {
  websiteId: "49bf16ab-5ee4-4e38-9454-cac8f47e03e4",
  scriptSrc: UMAMI_SCRIPT,
  domain: "",
}

const PROD_CONFIG: TrackerConfig = {
  websiteId: "f0ddb47e-8e3c-46c7-87bd-1c077fefd501",
  scriptSrc: UMAMI_SCRIPT,
  domain: DOMAIN,
}

const IS_PROD = process.env.VERCEL_ENV === "production"

export const TRACKER_CONFIG = IS_PROD ? PROD_CONFIG : DEV_CONFIG

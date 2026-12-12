export const DOWNLOAD_FAILURE = {
  LOGIN_REQUIRED: "LOGIN_REQUIRED",
  NOT_FOUND: "NOT_FOUND",
  ACCESS_DENIED: "ACCESS_DENIED",
  WEB_PAGE: "WEB_PAGE",
  NETWORK: "NETWORK",
  SERVER: "SERVER",
  NO_SPACE: "NO_SPACE",
  SAVE_FAILED: "SAVE_FAILED",
  CANCELLED: "CANCELLED",
  UNKNOWN: "UNKNOWN",
} as const

export type DownloadFailureReason = (typeof DOWNLOAD_FAILURE)[keyof typeof DOWNLOAD_FAILURE]

export interface DownloadFailure {
  name: string
  reason: DownloadFailureReason
}

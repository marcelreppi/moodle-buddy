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

// What the popup tells the user about each reason. Kept here and not in the Vue component,
// because the type check (tsc) does not read Vue files: a new reason without a text is a type
// error right away.
export const DOWNLOAD_FAILURE_EXPLANATION: Record<DownloadFailureReason, string> = {
  LOGIN_REQUIRED: "Login required.",
  NOT_FOUND: "The file could not be found.",
  ACCESS_DENIED: "The server denied access.",
  WEB_PAGE: "The link returned a web page instead of a file.",
  NETWORK: "The connection failed. Check your network and try again.",
  SERVER: "The server could not deliver the file.",
  NO_SPACE: "Free up some disk space and try again.",
  SAVE_FAILED: "The browser could not save the file.",
  CANCELLED: "The download was cancelled in the browser.",
  UNKNOWN: "The download failed. Try opening the file in Moodle.",
}

export interface DownloadFailure {
  name: string
  reason: DownloadFailureReason
}

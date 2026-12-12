import { DOWNLOAD_FAILURE, DownloadFailureReason } from "@shared/downloadFailure"

export function interruptionReason(code: string): DownloadFailureReason {
  switch (code) {
    case "FILE_NO_SPACE":
      return DOWNLOAD_FAILURE.NO_SPACE
    case "SERVER_FORBIDDEN":
    case "SERVER_UNAUTHORIZED":
      return DOWNLOAD_FAILURE.ACCESS_DENIED
    case "USER_CANCELED":
      return DOWNLOAD_FAILURE.CANCELLED
  }
  if (code.startsWith("NETWORK_")) return DOWNLOAD_FAILURE.NETWORK
  if (code.startsWith("FILE_")) return DOWNLOAD_FAILURE.SAVE_FAILED
  if (code.startsWith("SERVER_")) return DOWNLOAD_FAILURE.SERVER
  return DOWNLOAD_FAILURE.UNKNOWN
}

export function requestFailureReason(message: string): DownloadFailureReason {
  switch (message) {
    case "Failed to fetch":
    case "NetworkError when attempting to fetch resource.":
    case "Load failed":
      return DOWNLOAD_FAILURE.NETWORK
    case "Download canceled by the user":
      return DOWNLOAD_FAILURE.CANCELLED
    default:
      return DOWNLOAD_FAILURE.UNKNOWN
  }
}

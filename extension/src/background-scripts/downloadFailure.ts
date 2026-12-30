import { DOWNLOAD_FAILURE, DownloadFailureReason } from "@shared/downloadFailure"

const FAILURE_BY_INTERRUPT_CODE: Record<string, DownloadFailureReason> = {
  FILE_NO_SPACE: DOWNLOAD_FAILURE.NO_SPACE,
  SERVER_FORBIDDEN: DOWNLOAD_FAILURE.ACCESS_DENIED,
  SERVER_UNAUTHORIZED: DOWNLOAD_FAILURE.ACCESS_DENIED,
  USER_CANCELED: DOWNLOAD_FAILURE.CANCELLED,
}

const FAILURE_BY_INTERRUPT_CODE_PREFIX: Record<string, DownloadFailureReason> = {
  NETWORK_: DOWNLOAD_FAILURE.NETWORK,
  FILE_: DOWNLOAD_FAILURE.SAVE_FAILED,
  SERVER_: DOWNLOAD_FAILURE.SERVER,
}

// Chrome, Firefox and Safari each word a failed fetch differently
export const NETWORK_ERROR_MESSAGES = [
  "Failed to fetch",
  "NetworkError when attempting to fetch resource.",
  "Load failed",
]
export const CANCELLED_BY_USER_MESSAGE = "Download canceled by the user"

export function getInterruptionFailureReason(interruptCode: string): DownloadFailureReason {
  const failureOfCode = FAILURE_BY_INTERRUPT_CODE[interruptCode]
  if (failureOfCode !== undefined) {
    return failureOfCode
  }

  const matchingPrefix = Object.keys(FAILURE_BY_INTERRUPT_CODE_PREFIX).find((prefix) =>
    interruptCode.startsWith(prefix)
  )
  if (matchingPrefix !== undefined) {
    return FAILURE_BY_INTERRUPT_CODE_PREFIX[matchingPrefix]
  }

  return DOWNLOAD_FAILURE.UNKNOWN
}

export function getRequestFailureReason(errorMessage: string): DownloadFailureReason {
  if (NETWORK_ERROR_MESSAGES.includes(errorMessage)) {
    return DOWNLOAD_FAILURE.NETWORK
  }
  if (errorMessage === CANCELLED_BY_USER_MESSAGE) {
    return DOWNLOAD_FAILURE.CANCELLED
  }
  return DOWNLOAD_FAILURE.UNKNOWN
}

import {
  DOWNLOAD_FAILURE,
  DOWNLOAD_FAILURE_EXPLANATION,
  type DownloadFailure,
  type DownloadFailureReason,
} from "@shared/downloadFailure"

export interface FailureGroup {
  reason: DownloadFailureReason
  explanation: string
  names: string[]
}

export const UNNAMED_RESOURCE_LABEL = "Unnamed resource"
export const LOGIN_REQUIRED_TITLE = "Moodle asked you to log in again"
export const LOGIN_REQUIRED_ADVICE =
  "Log in to Moodle, reload the page and start the download again."

/** Failed files by reason, so that every explanation is only shown once. */
export function groupFailures(failures: DownloadFailure[]): FailureGroup[] {
  const namesByReason = new Map<DownloadFailureReason, string[]>()
  for (const { reason, name } of failures) {
    const namesOfReason = namesByReason.get(reason) ?? []
    namesOfReason.push(name || UNNAMED_RESOURCE_LABEL)
    namesByReason.set(reason, namesOfReason)
  }

  return [...namesByReason].map(([reason, names]) => ({
    reason,
    explanation: DOWNLOAD_FAILURE_EXPLANATION[reason],
    names,
  }))
}

export function isLoginFailure(group: FailureGroup): boolean {
  return group.reason === DOWNLOAD_FAILURE.LOGIN_REQUIRED
}

import logger from "@shared/logger"

type DownloadMatcher = (id: number) => boolean

// The browser stops an extension's background script 30 seconds after its last event or API
// call. A file that takes longer sends no event in the meantime.
const CHECK_INTERVAL_MILLIS = 20_000
// A download that the student paused or never confirmed must not keep the script running forever
const MAX_CHECKS_WITHOUT_PROGRESS = 15

let timer: ReturnType<typeof setInterval> | undefined
let receivedBytes = 0
let checksWithoutProgress = 0

// Without an answer of the browser the downloads count as not making progress
async function getReceivedBytes(isOwnDownload: DownloadMatcher): Promise<number> {
  try {
    const runningDownloads = await chrome.downloads.search({ state: "in_progress" })
    return runningDownloads
      .filter((download) => isOwnDownload(download.id))
      .reduce((sum, download) => sum + download.bytesReceived, 0)
  } catch (err) {
    logger.error(err)
    return receivedBytes
  }
}

function stopKeepingAlive() {
  clearInterval(timer)
  timer = undefined
}

async function checkDownloads(hasDownloads: () => boolean, isOwnDownload: DownloadMatcher) {
  if (!hasDownloads()) {
    stopKeepingAlive()
    return
  }

  const currentReceivedBytes = await getReceivedBytes(isOwnDownload)
  const hasProgress = currentReceivedBytes !== receivedBytes
  receivedBytes = currentReceivedBytes
  checksWithoutProgress = hasProgress ? 0 : checksWithoutProgress + 1
  if (checksWithoutProgress >= MAX_CHECKS_WITHOUT_PROGRESS) {
    stopKeepingAlive()
  }
}

/** Keeps the background script running as long as downloads make progress. */
export function keepAliveDuringDownloads(
  hasDownloads: () => boolean,
  isOwnDownload: DownloadMatcher
) {
  checksWithoutProgress = 0
  timer ??= setInterval(() => {
    void checkDownloads(hasDownloads, isOwnDownload)
  }, CHECK_INTERVAL_MILLIS)
}

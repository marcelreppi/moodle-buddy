// The browser stops an extension's background script 30 seconds after its last event or API
// call. A file that takes longer sends no event in the meantime.
const CHECK_INTERVAL_MILLIS = 20_000
// A download that the student paused or never confirmed must not keep the script running forever
const MAX_CHECKS_WITHOUT_PROGRESS = 15

let timer: ReturnType<typeof setInterval> | undefined
let receivedBytes = 0
let checksWithoutProgress = 0

async function getReceivedBytes(): Promise<number> {
  const runningDownloads = await chrome.downloads.search({ state: "in_progress" })
  return runningDownloads.reduce((sum, download) => sum + download.bytesReceived, 0)
}

function stopKeepingAlive() {
  clearInterval(timer)
  timer = undefined
}

async function checkDownloads(hasDownloads: () => boolean) {
  if (!hasDownloads()) {
    stopKeepingAlive()
    return
  }

  const currentReceivedBytes = await getReceivedBytes()
  const hasProgress = currentReceivedBytes !== receivedBytes
  receivedBytes = currentReceivedBytes
  checksWithoutProgress = hasProgress ? 0 : checksWithoutProgress + 1
  if (checksWithoutProgress >= MAX_CHECKS_WITHOUT_PROGRESS) {
    stopKeepingAlive()
  }
}

/** Keeps the background script running as long as downloads make progress. */
export function keepAliveDuringDownloads(hasDownloads: () => boolean) {
  checksWithoutProgress = 0
  timer ??= setInterval(() => {
    checkDownloads(hasDownloads).catch(() => {})
  }, CHECK_INTERVAL_MILLIS)
}

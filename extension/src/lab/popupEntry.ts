import "./labQuery"
import "./fakeChrome"
import "../popup/main"

const SIZE_MESSAGE_TYPE = "mb-lab-size"
const ACTION_QUERY_PARAMETER = "action"
const DOWNLOAD_ACTION = "download"
const DOWNLOAD_BUTTON_SELECTOR = "[data-testid='download-button']"
const BUTTON_POLL_MS = 100

function reportSize() {
  const { height } = document.body.getBoundingClientRect()
  window.parent.postMessage({ type: SIZE_MESSAGE_TYPE, height: Math.ceil(height) }, "*")
}

new ResizeObserver(reportSize).observe(document.body)

// Lets the lab show a running download without anybody clicking
function clickDownloadWhenReady() {
  const poll = setInterval(() => {
    const button = document.querySelector<HTMLButtonElement>(DOWNLOAD_BUTTON_SELECTOR)
    if (button === null || button.disabled) return

    clearInterval(poll)
    button.click()
  }, BUTTON_POLL_MS)
}

const requestedAction = new URLSearchParams(location.search).get(ACTION_QUERY_PARAMETER)
if (requestedAction === DOWNLOAD_ACTION) {
  clickDownloadWhenReady()
}

document.querySelectorAll(".version").forEach((node) => {
  node.textContent = chrome.runtime.getManifest().version
})

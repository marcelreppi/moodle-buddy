import { showExtensionVersion } from "../extensionVersion"

document.querySelector("#info")?.addEventListener("click", () => {
  chrome.tabs.create({
    url: "/pages/information/information.html",
  })
})

showExtensionVersion()

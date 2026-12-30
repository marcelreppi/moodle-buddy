export function showExtensionVersion(): void {
  const versionSpan = document.querySelector<HTMLSpanElement>("#version")
  if (versionSpan) {
    versionSpan.textContent = `(v. ${chrome.runtime.getManifest().version})`
  }
}

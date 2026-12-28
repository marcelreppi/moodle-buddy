import { expect, test } from "../support/fixtures"

const TIME_TO_OPEN_A_VIDEO_MS = 4000

test.describe("video service page", () => {
  test("lists the videos instead of scanning the page as an activity", async ({ extension }) => {
    const page = await extension.openMoodlePage("/mod/videoservice/view.php/cm/1070/browse")
    const popup = await extension.openPopup(page)

    await expect(popup.unsupportedView).toBeHidden()
    await expect(popup.errorView).toBeHidden()
    expect(await popup.waitForScan()).toBe(2)
    await expect(popup.page.getByLabel("2 video(s)")).toBeChecked()

    const scanResult = (await extension.messages("SCAN_RESULT")).pop()
    expect(
      scanResult?.videoResources?.map((video: { name: string; href: string }) => [
        video.name,
        new URL(video.href).pathname,
      ])
    ).toEqual([
      ["Lecture 1: Plankton", "/mod/videoservice/view.php/cm/1070/video/501/view"],
      ["Lecture 2: Coral reefs", "/mod/videoservice/view.php/cm/1070/video/502/view"],
    ])
  })

  test("finds the videos by their type", async ({ extension }) => {
    const page = await extension.openMoodlePage("/mod/videoservice/view.php/cm/1070/browse")
    const popup = await extension.openPopup(page)
    await popup.waitForScan()
    await popup.openDetailedSelection()

    await popup.searchField.fill("type:video")

    expect(await popup.listedResourceTypes()).toEqual([
      ["Lecture 1: Plankton", "Video - search with type:video"],
      ["Lecture 2: Coral reefs", "Video - search with type:video"],
    ])
  })

  test("opens no further video after a cancel", async ({ extension }) => {
    const page = await extension.openMoodlePage("/mod/videoservice/view.php/cm/1070/browse")
    const openedVideos: string[] = []
    await page.exposeFunction("reportOpenedVideo", (href: string) => openedVideos.push(href))
    // The real page shows a video without loading another page
    await page.evaluate(() => {
      document.addEventListener("click", (event) => {
        event.preventDefault()
        const { href } = (event.target as Element).closest("a")!
        if (href.endsWith("view")) (window as any).reportOpenedVideo(href)
      })
    })
    const popup = await extension.openPopup(page)
    await popup.waitForScan()

    await popup.page.getByRole("button", { name: "Download" }).click()
    await expect.poll(() => openedVideos).toHaveLength(1)
    await popup.page.getByRole("button", { name: "Cancel" }).click()
    await page.evaluate(() => {
      document.body.insertAdjacentHTML(
        "beforeend",
        '<video src="/mod/videoservice/file.php/501.mp4"></video><a href="/browse">Back</a>'
      )
    })
    await page.waitForTimeout(TIME_TO_OPEN_A_VIDEO_MS)

    expect(openedVideos).toHaveLength(1)
    expect(await extension.messages("DOWNLOAD")).toEqual([])
  })
})

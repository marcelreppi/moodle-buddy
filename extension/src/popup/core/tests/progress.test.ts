import { describe, expect, it } from "vitest"

import { DOWNLOAD_FAILURE } from "@shared/downloadFailure"
import { groupFailures, UNNAMED_RESOURCE_LABEL } from "../failures"
import { describeResources } from "../labels"
import { getPercent, pluralize, toDownloadProgress } from "../progress"
import { buildResource } from "./testHelpers"

describe("toDownloadProgress", () => {
  it("counts failed files as attempted, because the downloader takes them out of the total", () => {
    const progress = toDownloadProgress({ total: 13, completed: 5, errors: 2 })

    expect(progress).toMatchObject({ completed: 5, attempted: 15, failed: 2 })
  })

  it("is complete for a download without files, e.g. an empty folder", () => {
    expect(getPercent(0, 0)).toBe(100)
  })

  it("only reaches 100 percent when every file is there", () => {
    expect(getPercent(199, 200)).toBe(99)
    expect(getPercent(200, 200)).toBe(100)
  })
})

describe("pluralize", () => {
  it("uses the singular for one", () => {
    expect(pluralize(1, "file")).toBe("1 file")
    expect(pluralize(0, "file")).toBe("0 files")
    expect(pluralize(2, "activity", "activities")).toBe("2 activities")
  })
})

describe("describeResources", () => {
  it("names files, videos and folders", () => {
    const resources = [
      buildResource({ name: "Slides" }),
      buildResource({ name: "Sheet" }),
      buildResource({ name: "Reading pack", type: "folder" }),
    ]

    expect(describeResources(resources)).toBe("2 files and 1 folder")
    expect(describeResources([buildResource({ name: "Lecture", type: "videoservice" })])).toBe(
      "1 video"
    )
    expect(describeResources([])).toBe("0 files")
  })
})

describe("groupFailures", () => {
  it("shows every reason once with all its files", () => {
    const groups = groupFailures([
      { name: "Slides", reason: DOWNLOAD_FAILURE.NOT_FOUND },
      { name: "Sheet", reason: DOWNLOAD_FAILURE.NETWORK },
      { name: "", reason: DOWNLOAD_FAILURE.NOT_FOUND },
    ])

    expect(groups.map((group) => group.reason)).toEqual([
      DOWNLOAD_FAILURE.NOT_FOUND,
      DOWNLOAD_FAILURE.NETWORK,
    ])
    expect(groups[0].names).toEqual(["Slides", UNNAMED_RESOURCE_LABEL])
  })
})

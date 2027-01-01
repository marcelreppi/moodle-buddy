import { describe, expect, it } from "vitest"
import { DEFAULT_PROGRESS, MAX_IN_PROGRESS, MAX_PROGRESS, calculateProgress } from "../progress"

describe("calculateProgress", () => {
  it("stays below 100% when completed equals total but isCompleted is false (e.g. pending cleanup)", () => {
    expect(calculateProgress(1, 1, false)).toBe(MAX_IN_PROGRESS)
    expect(calculateProgress(0, 0, false)).toBe(DEFAULT_PROGRESS)
  })

  it("reaches 100% once isCompleted is true", () => {
    expect(calculateProgress(1, 1, true)).toBe(MAX_PROGRESS)
    expect(calculateProgress(0, 0, true)).toBe(MAX_PROGRESS)
  })

  it("rounds down so 99 of 100 files does not report 100%", () => {
    expect(calculateProgress(100, 99, false)).toBe(MAX_IN_PROGRESS)
    expect(calculateProgress(100, 99)).toBe(MAX_IN_PROGRESS)
  })

  it("keeps the minimum visible progress bar width at the start", () => {
    expect(calculateProgress(100, 0, false)).toBe(DEFAULT_PROGRESS)
    expect(calculateProgress(100, 0)).toBe(DEFAULT_PROGRESS)
  })
})

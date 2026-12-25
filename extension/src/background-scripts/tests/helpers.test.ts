import { describe, expect, it } from "vitest"

import { parseFileNameFromContentDisposition } from "../helpers"

describe("parseFileNameFromContentDisposition", () => {
  const cases: [string | null, string][] = [
    [null, ""],
    ["", ""],
    ["inline", ""],
    [`attachment; filename="lecture 01.pdf"`, "lecture 01.pdf"],
    [`inline; filename=lecture.pdf`, "lecture.pdf"],
    [`attachment; filename="a \\"quoted\\" name.pdf"`, `a "quoted" name.pdf`],
    [`attachment; filename*=UTF-8''%C3%9Cbung%2001.pdf`, "Übung 01.pdf"],
    [`attachment; filename="fallback.pdf"; filename*=utf-8'de'L%C3%B6sung.pdf`, "Lösung.pdf"],
    // A broken extended value falls back to the plain one
    [`attachment; filename="fallback.pdf"; filename*=UTF-8''%E0%A4%A`, "fallback.pdf"],
    // UTF-8 bytes that were sent without encoding
    [`attachment; filename="Ã\u009cbung.pdf"`, "Übung.pdf"],
    [`attachment; filename="café.pdf"`, "café.pdf"],
    [`attachment; filename="C:\\\\temp\\\\notes.txt"`, "notes.txt"],
    [`attachment; filename="../../notes.txt"`, "notes.txt"],
  ]

  it.each(cases)("%j", (header, expected) => {
    expect(parseFileNameFromContentDisposition(header)).toBe(expected)
  })
})

import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { Session, login } from "./http.mjs"
import { normalizeJson, normalizePage } from "./normalize.mjs"

/**
 * The pages a student visits, by fixture name. Pages marked optional do not exist in every
 * Moodle version; they are skipped when the site answers with an error.
 */
export function planPages(manifest) {
  const { topics, weeks, paged } = manifest.courses
  const section = (course, key) => course.sections.find((s) => s.key === key)
  const module = (key) => topics.modules[key]

  const pages = [
    { key: "dashboard", path: "/my/" },
    // The "My courses" page was split off the dashboard in Moodle 4.0.
    { key: "my-courses", path: "/my/courses.php", optional: true },
    { key: "course-topics", path: `/course/view.php?id=${topics.id}` },
    { key: "course-weeks", path: `/course/view.php?id=${weeks.id}` },
    { key: "course-paged", path: `/course/view.php?id=${paged.id}` },
  ]

  // One section per page. Up to Moodle 4.3 these are rendered by course/view.php itself,
  // from 4.4 on the request is redirected to course/section.php.
  for (const key of ["files", "folders", "activities"]) {
    pages.push({
      key: `section-paged-${key}`,
      path: `/course/view.php?id=${paged.id}&section=${section(paged, key).num}`,
    })
  }

  // course/section.php (Moodle 4.4+) also exists for courses that show all sections on one
  // page. The section that contains the subsection and the subsection itself are taken here.
  pages.push({
    key: "section-topics-nested",
    path: `/course/section.php?id=${section(topics, "nested").id}`,
    optional: true,
  })
  const subsection = section(topics, "subsection")
  if (subsection) {
    pages.push({
      key: "section-topics-subsection",
      path: `/course/section.php?id=${subsection.id}`,
    })
  }

  pages.push(
    { key: "activity-assign", path: `/mod/assign/view.php?id=${module("assign").cmid}` },
    { key: "activity-folder", path: `/mod/folder/view.php?id=${module("folder-page").cmid}` },
    { key: "activity-page", path: `/mod/page/view.php?id=${module("page").cmid}` },
    // The resources overview was replaced by the activities overview in Moodle 5.0.
    { key: "resources-index", path: `/course/resources.php?id=${topics.id}`, optional: true }
  )

  return pages
}

/**
 * Logs in as the seeded student and saves every planned page below `outDir`.
 * Returns what was captured: fixture name -> requested path, final path and HTTP status.
 */
export async function capturePages({ port, outDir, manifest, credentials }) {
  const capturedAt = Math.floor(Date.now() / 1000)
  const session = new Session(port)
  const sesskey = await login(session, credentials.username, credentials.password)
  const context = { sesskey, capturedAt }

  await mkdir(outDir, { recursive: true })
  const captured = {}

  for (const page of planPages(manifest)) {
    const response = await session.get(page.path)
    const entry = { requested: page.path, path: response.path, status: response.status }

    if (response.status !== 200) {
      if (!page.optional) {
        throw new Error(`${page.path} answered HTTP ${response.status}`)
      }
      console.log(`  ${page.key}: not available (HTTP ${response.status})`)
      captured[page.key] = entry
      continue
    }
    if (response.path.startsWith("/login/")) {
      throw new Error(`${page.path} redirected to the login page`)
    }

    await writeFile(path.join(outDir, `${page.key}.html`), normalizePage(response.body, context))
    captured[page.key] = entry
    console.log(`  ${page.key}: ${response.path}`)
  }

  return { captured, session, context }
}

/**
 * The dashboard and "My courses" page load their course cards through this web service after
 * the page has rendered, so the course list is not part of the captured HTML. The answer is
 * stored next to the pages to document what those cards are built from.
 */
export async function captureEnrolledCourses({ session, context, outFile }) {
  const methodname = "core_course_get_enrolled_courses_by_timeline_classification"
  const response = await session.postJson(
    `/lib/ajax/service.php?sesskey=${context.sesskey}&info=${methodname}`,
    [
      {
        index: 0,
        methodname,
        args: { offset: 0, limit: 0, classification: "all", sort: "fullname" },
      },
    ]
  )
  const answer = JSON.parse(response.body)
  if (!Array.isArray(answer) || answer[0].error) {
    throw new Error(`${methodname} failed: ${response.body.slice(0, 500)}`)
  }

  const courses = normalizeJson(answer[0].data.courses, context)
  await mkdir(path.dirname(outFile), { recursive: true })
  await writeFile(outFile, `${JSON.stringify(courses, null, 2)}\n`)
}

import { content } from "../../../test/moodle-matrix/seed"
import { expect, test, versionNumber } from "../support/realMoodle"

test("finds the courses of the student on the page that lists them", async ({
  student,
  extension,
  realMoodle,
}) => {
  // Since Moodle 4.0 the courses have a page of their own. Before, the dashboard listed them.
  const coursesPage = versionNumber(realMoodle.version) >= 400 ? "/my/courses.php" : "/my/"

  const page = await student.open(coursesPage)
  const popup = await extension.openPopup(page)

  const courses = await popup.waitForCourses()
  expect([...courses].sort()).toEqual(content.courses.map((course) => course.fullname).sort())

  // Every course page was fetched and read in the background
  const courseLinks = Object.values(realMoodle.manifest.courses)
    .map((course) => `${realMoodle.origin}/course/view.php?id=${course.id}`)
    .sort()
  const storage = await extension.storage()
  expect([...storage.overviewCourseLinks].sort()).toEqual(courseLinks)
  expect(Object.keys(storage.courseData).sort()).toEqual(courseLinks)
})

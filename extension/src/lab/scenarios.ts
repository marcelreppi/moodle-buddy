import {
  Activity,
  DashboardCourseData,
  ExtensionOptions,
  Resource,
  ResourceTypes,
  SupportedPage,
  VideoServiceResource,
} from "@types"
import { DOWNLOAD_FAILURE, DownloadFailure } from "@shared/downloadFailure"
import defaultExtensionOptions from "@shared/defaultExtensionOptions"

export const MOODLE_URL = "https://moodle.example.edu"
const COURSE_NAME = "Distributed Systems"
const COURSE_SHORTCUT = "DS-WS26"

export interface Scenario {
  id: string
  title: string
  description: string
  page?: SupportedPage
  hasContentScript: boolean
  hasError: boolean
  staysLoading: boolean
  staysScanning: boolean
  options: ExtensionOptions
  nUpdates: number
  totalDownloadedFiles: number
  courseName: string
  courseShortcut: string
  resources: Resource[]
  activities: Activity[]
  videoResources: VideoServiceResource[]
  courses: DashboardCourseData[]
  failures: DownloadFailure[]
  loginRequired: boolean
}

interface ResourceSeed {
  name: string
  type?: ResourceTypes
  isNew?: boolean
  isUpdated?: boolean
}

const COURSE_SECTIONS: [string, ResourceSeed[]][] = [
  [
    "General",
    [{ name: "Course syllabus" }, { name: "Lecture schedule and room plan (winter term)" }],
  ],
  [
    "Week 1 – Introduction",
    [
      { name: "Lecture 1 slides" },
      { name: "Exercise sheet 1" },
      { name: "Reading: Time, Clocks, and the Ordering of Events in a Distributed System" },
    ],
  ],
  [
    "Week 2 – Time and Clocks",
    [
      { name: "Lecture 2 slides" },
      { name: "Exercise sheet 2" },
      { name: "Solutions for exercise sheet 1" },
      { name: "Reading pack", type: "folder" },
    ],
  ],
  [
    "Week 3 – Consensus",
    [
      { name: "Lecture 3 slides", isNew: true },
      { name: "Exercise sheet 3", isNew: true },
      { name: "Raft paper (extended version)", isNew: true },
      { name: "Lab material", type: "folder", isNew: true },
    ],
  ],
  [
    "Exam",
    [
      { name: "Old exams", type: "folder" },
      { name: "Formula sheet", isUpdated: true },
    ],
  ],
]

function buildResources(sections: [string, ResourceSeed[]][], keepsUpdates: boolean): Resource[] {
  let resourceIndex = 0
  return sections.flatMap(([section, seeds], sectionIndex) =>
    seeds.map((seed) => {
      resourceIndex++
      return {
        href: `${MOODLE_URL}/mod/resource/view.php?id=${resourceIndex}`,
        name: seed.name,
        section,
        sectionIndex: sectionIndex + 1,
        resourceIndex,
        type: seed.type ?? "file",
        isNew: keepsUpdates && (seed.isNew ?? false),
        isUpdated: keepsUpdates && (seed.isUpdated ?? false),
      }
    })
  )
}

function buildActivity(name: string, activityType: string, id: number, isNew: boolean): Activity {
  return {
    href: `${MOODLE_URL}/mod/${activityType}/view.php?id=${id}`,
    name,
    section: "Week 3 – Consensus",
    sectionIndex: 4,
    resourceIndex: id,
    type: "activity",
    activityType,
    isNew,
    isUpdated: false,
  }
}

function buildCourseResources(count: number, newCount: number, courseId: number): Resource[] {
  const names = ["Lecture slides", "Exercise sheet", "Solutions", "Reading", "Lab notes"]
  return Array.from({ length: count }, (_, index) => ({
    href: `${MOODLE_URL}/mod/resource/view.php?id=${courseId * 100 + index}`,
    name: `${names[index % names.length]} ${Math.floor(index / names.length) + 1}`,
    section: `Week ${Math.floor(index / 3) + 1}`,
    sectionIndex: Math.floor(index / 3) + 1,
    resourceIndex: index + 1,
    type: "file",
    isNew: index >= count - newCount,
    isUpdated: false,
  }))
}

interface CourseSeed {
  name: string
  resources: number
  newResources?: number
  newActivities?: string[]
  isFirstScan?: boolean
}

const COURSE_SEEDS: CourseSeed[] = [
  { name: "Distributed Systems", resources: 15, newResources: 4, newActivities: ["Assignment 3"] },
  { name: "Machine Learning 1", resources: 22, newResources: 2 },
  {
    name: "Introduction to Human-Computer Interaction and Interface Design",
    resources: 9,
    newActivities: ["Forum: Project groups", "Quiz 2"],
  },
  { name: "Linear Algebra for Computer Scientists", resources: 31 },
  { name: "Software Engineering Project", resources: 6, isFirstScan: true },
  { name: "Operating Systems", resources: 18 },
  { name: "Scientific Writing", resources: 0 },
  { name: "Database Systems", resources: 27 },
]

function buildCourses(seeds: CourseSeed[]): DashboardCourseData[] {
  return seeds.map((seed, index) => {
    const courseId = index + 1
    const newActivities = seed.newActivities ?? []
    return {
      name: seed.name,
      link: `${MOODLE_URL}/course/view.php?id=${courseId}`,
      isNew: seed.isFirstScan ?? false,
      resources: buildCourseResources(seed.resources, seed.newResources ?? 0, courseId),
      activities: newActivities.map((name, activityIndex) =>
        buildActivity(name, "assign", courseId * 1000 + activityIndex, true)
      ),
    }
  })
}

function buildVideos(): VideoServiceResource[] {
  const names = ["Lecture 1 – Introduction", "Lecture 2 – Time and Clocks", "Lecture 3 – Consensus"]
  return names.map((name, index) => ({
    href: `${MOODLE_URL}/mod/videoservice/view.php/video/${index + 1}`,
    src: `${MOODLE_URL}/videos/${index + 1}.mp4`,
    name,
    section: "",
    sectionIndex: 0,
    resourceIndex: index + 1,
    type: "videoservice",
    isNew: false,
    isUpdated: false,
  }))
}

const BASE_SCENARIO: Omit<Scenario, "id" | "title" | "description"> = {
  page: "course",
  hasContentScript: true,
  hasError: false,
  staysLoading: false,
  staysScanning: false,
  options: { ...defaultExtensionOptions, defaultMoodleURL: `${MOODLE_URL}/my/` },
  nUpdates: 0,
  totalDownloadedFiles: 0,
  courseName: COURSE_NAME,
  courseShortcut: COURSE_SHORTCUT,
  resources: [],
  activities: [],
  videoResources: [],
  courses: [],
  failures: [],
  loginRequired: false,
}

const NEW_ACTIVITIES = [
  buildActivity("Assignment 3: Implement Raft", "assign", 901, true),
  buildActivity("Forum: Questions about the lab", "forum", 902, true),
]

const RATING_HINT_FILE_COUNT = 120

export const SCENARIOS: Scenario[] = [
  {
    ...BASE_SCENARIO,
    id: "course-new",
    title: "Course with new files",
    description: "4 new files, 1 updated file and 2 new activities since the last visit",
    resources: buildResources(COURSE_SECTIONS, true),
    activities: NEW_ACTIVITIES,
    nUpdates: 7,
  },
  {
    ...BASE_SCENARIO,
    id: "course",
    title: "Course, nothing new",
    description: "The everyday case: grab everything or pick a few files",
    resources: buildResources(COURSE_SECTIONS, false),
  },
  {
    ...BASE_SCENARIO,
    id: "course-options",
    title: "Course with file name options",
    description: "The option to change file names in the popup is switched on",
    resources: buildResources(COURSE_SECTIONS, false),
    options: { ...BASE_SCENARIO.options, showDownloadOptions: true },
  },
  {
    ...BASE_SCENARIO,
    id: "course-failures",
    title: "Download with failures",
    description: "Two files fail and Moodle asks for a new login",
    resources: buildResources(COURSE_SECTIONS, false),
    failures: [
      { name: "Raft paper (extended version)", reason: DOWNLOAD_FAILURE.NOT_FOUND },
      { name: "Formula sheet", reason: DOWNLOAD_FAILURE.LOGIN_REQUIRED },
    ],
    loginRequired: true,
  },
  {
    ...BASE_SCENARIO,
    id: "course-empty",
    title: "Course without files",
    description: "Nothing to download on this page",
  },
  {
    ...BASE_SCENARIO,
    id: "course-scanning",
    title: "Course is being scanned",
    description: "The moment before the files are known",
    staysScanning: true,
  },
  {
    ...BASE_SCENARIO,
    id: "dashboard",
    title: "Dashboard",
    description: "8 courses, 3 of them with updates",
    page: "dashboard",
    courses: buildCourses(COURSE_SEEDS),
    nUpdates: 9,
  },
  {
    ...BASE_SCENARIO,
    id: "dashboard-quiet",
    title: "Dashboard, nothing new",
    description: "All caught up",
    page: "dashboard",
    courses: buildCourses(COURSE_SEEDS.map(({ name, resources }) => ({ name, resources }))),
  },
  {
    ...BASE_SCENARIO,
    id: "dashboard-scanning",
    title: "Dashboard is being scanned",
    description: "Courses are read one after the other",
    page: "dashboard",
    courses: buildCourses(COURSE_SEEDS),
    staysScanning: true,
  },
  {
    ...BASE_SCENARIO,
    id: "dashboard-empty",
    title: "Dashboard without courses",
    description: "No course was found on the page",
    page: "dashboard",
  },
  {
    ...BASE_SCENARIO,
    id: "videoservice",
    title: "Video page",
    description: "Lecture recordings",
    page: "videoservice",
    videoResources: buildVideos(),
  },
  {
    ...BASE_SCENARIO,
    id: "unsupported",
    title: "Not on Moodle, with updates",
    description: "Any other website while the background scan found 4 updates",
    page: undefined,
    nUpdates: 4,
  },
  {
    ...BASE_SCENARIO,
    id: "unsupported-first",
    title: "Not on Moodle, first use",
    description: "Moodle Buddy does not know the Moodle of the student yet",
    page: undefined,
    options: { ...BASE_SCENARIO.options, defaultMoodleURL: "" },
  },
  {
    ...BASE_SCENARIO,
    id: "error",
    title: "Something went wrong",
    description: "The page could not be scanned",
    hasError: true,
  },
  {
    ...BASE_SCENARIO,
    id: "rating",
    title: "Rating hint",
    description: "Shown once after many downloaded files",
    totalDownloadedFiles: RATING_HINT_FILE_COUNT,
  },
  {
    ...BASE_SCENARIO,
    id: "loading",
    title: "Loading",
    description: "The popup waits for the page",
    staysLoading: true,
  },
]

export const DEFAULT_SCENARIO_ID = "course-new"

export function findScenario(id: string | null): Scenario {
  const scenario = SCENARIOS.find((s) => s.id === id) ?? SCENARIOS.find(isDefaultScenario)
  return scenario as Scenario
}

function isDefaultScenario(scenario: Scenario): boolean {
  return scenario.id === DEFAULT_SCENARIO_ID
}

export interface LabFrame {
  id: string
  title: string
  description: string
  scenarioId: string
  action?: string
  freezeAt?: number
}

const FROZEN_COURSE_DOWNLOAD_FILES = 6
const FROZEN_DASHBOARD_DOWNLOAD_FILES = 2

const ACTION_FRAMES: LabFrame[] = [
  {
    id: "course-downloading",
    title: "Download is running",
    description: "After a click on the download button",
    scenarioId: "course",
    action: "download",
    freezeAt: FROZEN_COURSE_DOWNLOAD_FILES,
  },
  {
    id: "course-downloaded",
    title: "Download finished",
    description: "What stays on screen when all files arrived",
    scenarioId: "course",
    action: "download",
  },
  {
    id: "course-download-failed",
    title: "Download finished with failures",
    description: "Two files failed and Moodle asked for a new login",
    scenarioId: "course-failures",
    action: "download",
  },
  {
    id: "dashboard-downloading",
    title: "Dashboard download is running",
    description: "New files of several courses, one course after the other",
    scenarioId: "dashboard",
    action: "download",
    freezeAt: FROZEN_DASHBOARD_DOWNLOAD_FILES,
  },
]

const FRAME_ORDER = [
  "course-new",
  "course",
  "course-downloading",
  "course-downloaded",
  "course-download-failed",
  "course-options",
  "dashboard",
  "dashboard-downloading",
  "dashboard-quiet",
  "dashboard-scanning",
  "videoservice",
  "unsupported",
  "unsupported-first",
  "course-empty",
  "course-scanning",
  "dashboard-empty",
  "error",
  "rating",
  "loading",
]

function toFrame({ id, title, description }: Scenario): LabFrame {
  return { id, title, description, scenarioId: id }
}

const ALL_FRAMES = [
  ...SCENARIOS.filter((s) => s.id !== "course-failures").map(toFrame),
  ...ACTION_FRAMES,
]

export const LAB_FRAMES: LabFrame[] = FRAME_ORDER.map(
  (id) => ALL_FRAMES.find((frame) => frame.id === id) as LabFrame
)

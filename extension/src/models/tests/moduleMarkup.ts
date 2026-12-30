import MoodlePage from "../MoodlePage"

export function fileModule(id: number, name: string): string {
  return `
    <li id="module-${id}" class="activity resource modtype_resource">
      <a href="https://moodle.example.edu/mod/resource/view.php?id=${id}">
        <span class="instancename">${name}</span>
      </a>
    </li>`
}

export function sectionsOfResources(page: MoodlePage): [string, string, number][] {
  return page.resources.map((r) => [r.name, r.section, r.sectionIndex])
}

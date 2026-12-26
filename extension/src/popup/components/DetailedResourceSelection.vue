<template>
  <div class="flex flex-col items-center pt-1">
    <div class="flex items-start w-full border-b border-gray-300">
      <input
        v-model="searchInput"
        class="flex-1 min-w-0 px-2 pb-1.5 text-sm"
        type="text"
        placeholder="Search by name, or type:pdf"
      />
      <button
        class="text-gray-400 hover:text-gray-600 hover:cursor-pointer"
        type="button"
        title="How to search by file type"
        aria-label="How to search by file type"
        @click="openSearchHelpPage"
      >
        <QuestionMarkCircleIcon class="size-4 mt-0.5" />
      </button>
    </div>
    <div
      ref="selectionContainer"
      class="flex flex-col w-full pr-3.5 mt-1 text-sm max-h-56 overflow-y-scroll scrollbar"
      @mousedown="() => setMouseDown(true)"
      @mouseup="() => setMouseDown(false)"
    >
      <div v-if="filteredResources.length > 0">
        <label class="category" @input="(e) => onCategoryClick(e, 'all')">
          <span>All</span>
          <div>
            <input :ref="setCbRef('allCb')" class="mt-1" type="checkbox" />
          </div>
        </label>
      </div>

      <div v-if="fileResources.length > 0">
        <label class="category" @input="(e) => onCategoryClick(e, 'file')">
          <span>Files</span>
          <div>
            <input :ref="setCbRef('filesCb')" class="mt-1" type="checkbox" />
          </div>
        </label>
        <label
          v-for="(r, i) in fileResources"
          :id="`fileCb${String(i)}`"
          :key="`fileCb${String(i)}`"
          :data-href="r.href"
          class="resource"
          @mousemove="onMouseOver"
          @input="onCheck"
        >
          <span class="resource">{{ r.name }}</span>
          <div>
            <ArrowTopRightOnSquareIcon
              class="size-4 mt-0.5"
              @click.prevent="openURL(r.href)"
            ></ArrowTopRightOnSquareIcon>
          </div>
          <div>
            <input
              :ref="setCbRef(`fileCb${String(i)}`)"
              :data-href="r.href"
              type="checkbox"
              :checked="r.selected"
              class="mt-1"
            />
          </div>
        </label>
      </div>

      <div v-if="folderResources.length > 0">
        <label class="category" @input="(e) => onCategoryClick(e, 'folder')">
          <span>Folders</span>
          <div>
            <input :ref="setCbRef('foldersCb')" class="mt-1" type="checkbox" />
          </div>
        </label>
        <label
          v-for="(r, i) in folderResources"
          :id="`folderCb${String(i)}`"
          :key="`folderCb${String(i)}`"
          :data-href="r.href"
          class="resource"
          @mousemove="onMouseOver"
          @input="onCheck"
        >
          <span class="resource">{{ r.name || r.name }}</span>
          <div>
            <ArrowTopRightOnSquareIcon
              class="size-4 mt-0.5"
              @click.prevent="openURL(r.href)"
            ></ArrowTopRightOnSquareIcon>
          </div>
          <div>
            <input
              :ref="setCbRef(`folderCb${String(i)}`)"
              :data-href="r.href"
              type="checkbox"
              :checked="r.selected"
              class="mt-1"
            />
          </div>
        </label>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue"
import { Resource } from "types"
import { isFile, isFolder, isVideoServiceVideo, setResourceSelected } from "@shared/resourceHelpers"
import { getResourceMatcher } from "@shared/resourceSearch"
import useNavigation from "../composables/useNavigation"
import { onlyNewResources } from "../state"
import { ArrowTopRightOnSquareIcon, QuestionMarkCircleIcon } from "@heroicons/vue/24/outline"

type CbCategory = "all" | "file" | "folder"

const props = defineProps<{
  resources: Resource[]
}>()

const mouseDown = ref(false)
const searchInput = ref("")

const allCb = ref<HTMLInputElement>()
const cbRefs = reactive<Record<string, any>>({})
const setCbRef = (key: string) => (el: any) => (el ? (cbRefs[key] = el) : null)

const matchesSearch = computed(() => getResourceMatcher(searchInput.value))

const filteredResources = computed(() =>
  props.resources.filter((resource) => {
    const isHiddenByNewFilter = onlyNewResources.value && !resource.isNew
    return !isHiddenByNewFilter && matchesSearch.value(resource)
  })
)
const fileResources = computed(() =>
  filteredResources.value.filter((r) => isFile(r) || isVideoServiceVideo(r))
)
const folderResources = computed(() => filteredResources.value.filter(isFolder))

const onMouseOver = (e: Event) => {
  if (mouseDown.value) {
    const target = e.target as HTMLInputElement
    target.checked = true
    const dataset = target.parentElement?.dataset
    if (dataset && "href" in dataset) {
      setResourceSelected(props.resources, dataset.href ?? "", true)
    }
  }
}

const setMouseDown = (isDown: boolean) => (mouseDown.value = isDown)

const onCheck = (e: Event) => {
  const target = e.target as HTMLInputElement
  const { dataset } = target
  if (dataset && "href" in dataset) {
    setResourceSelected(props.resources, dataset.href ?? "", target.checked)
  }

  if (!target.checked && allCb.value) {
    allCb.value.checked = false
  }
}

const { openURL, openSearchHelpPage } = useNavigation()

const onCategoryClick = (e: Event, category: CbCategory) => {
  const target = e.target as HTMLInputElement
  Object.keys(cbRefs)
    .filter((refKey) => {
      const searchCategory = category === "all" ? "" : category
      return refKey.match(new RegExp(`.*${searchCategory}Cb`))
    })
    .forEach((refKey) => {
      const inputRef = cbRefs[refKey] as HTMLInputElement
      if (inputRef === null) return // User has filtered while clicking so some refs are undefined
      inputRef.checked = target.checked
      const { href } = inputRef.dataset
      setResourceSelected(props.resources, href ?? "", inputRef.checked)
    })
  if (!target.checked && allCb.value) {
    allCb.value.checked = false
  }
}
</script>

<style scoped>
label.resource {
  display: grid;
  grid-template-columns: minmax(0, 12fr) 1fr 1fr;
}

label.category {
  display: grid;
  grid-template-columns: 10fr 1fr;
  font-weight: 600;
  padding: 5px 0px;
}

label:hover {
  cursor: pointer;
  background-color: #dcdcdc53;
}

label span.resource {
  text-align: left;
  word-wrap: break-word;
  padding-left: 10px;
  padding-right: 5px;
}

label a {
  width: 100%;
  text-align: center;
}

label div {
  display: flex;
  justify-content: flex-end;
  align-items: flex-start;
}

label input {
  border: none;
}
</style>

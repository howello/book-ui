<template>
  <AppPage :loading="loading" skeleton="detail" :title="book?.title || '书本'" back>
    <template #action>
      <button v-if="book" class="act icon-btn" aria-label="编辑书本" @click="editBook">
        <AppIcon name="edit" :size="20" />
      </button>
    </template>
    <scroll-view class="scroll mobile-book-scroll" scroll-y>
      <view class="mobile-content">
        <view v-if="error" class="error-tip">{{ error }}</view>
        <template v-if="book">
          <view class="mobile-readhead">
            <ShelfCover :node="book" />
            <view class="grow">
              <text class="mobile-meta">{{ content.status || '在读' }}</text>
              <text class="mobile-book-title">{{ book.title }}</text>
              <text>{{ metaLine }}</text>
            </view>
          </view>
          <text v-if="content.intro || tags.length" class="mobile-book-intro mobile-muted">{{ [content.intro, tags.join('、')].filter(Boolean).join(' · ') }}</text>
          <view class="mobile-section"><text>感悟 · {{ notes.length }}</text><button class="mobile-cta" @click="writeNote">写感悟</button></view>
          <view class="mobile-filter">
            <button class="mobile-quiet" :aria-pressed="filter === 'all'" @click="filter = 'all'">全部 {{ notes.length }}</button>
            <button class="mobile-quiet" :aria-pressed="filter === 'image'" @click="toggleFilter('image')">含图片 {{ imageCount }}</button>
            <button class="mobile-quiet" :aria-pressed="filter === 'audio'" @click="toggleFilter('audio')">含语音 {{ audioCount }}</button>
          </view>
          <view class="mobile-filter-bar">
            <SortMenu :options="chapterFilters.map(chapter => chapter || '全部章节')" :index="Math.max(0, chapterFilters.indexOf(activeChapter))" @change="activeChapter = chapterFilters[$event]" />
            <SortMenu :options="sortLabels" :index="sortIndex" @change="setSort" />
          </view>
          <text v-if="!visibleNotes.length" class="mobile-muted">没有符合条件的感悟。</text>
          <button v-for="note in visibleNotes" :key="note.id" class="mobile-row" @click="openNote(note)">
            <view class="mobile-mini" />
            <view class="grow">
              <text class="mobile-label">{{ note.title }}</text>
              <text class="mobile-meta">{{ [statsOf(note).chapter, (parseContent(note).tags || []).join('、'), remarkCountOf(note) + ' 条备注'].filter(Boolean).join(' · ') }}</text>
            </view>
            <text class="mobile-arrow" aria-hidden="true">›</text>
          </button>
        </template>
      </view>
    </scroll-view>
    <template #footer><AppTabbar current="shelf" /></template>
    <AppToast />
  </AppPage>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import AppPage from '../../components/AppPage.vue'
import AppToast from '../../components/AppToast.vue'
import AppIcon from '../../components/AppIcon.vue'
import ShelfCover from '../../components/ShelfCover.vue'
import AppTabbar from '../../components/AppTabbar.vue'
import SortMenu from '../../components/SortMenu.vue'
import { ROUTES } from '../../shared/navigation'
import { fetchNodePage, useBookStore } from '../../shared/store'
import type { BookNode } from '../../shared/types'
import { parseContent } from '../../shared/types'
import { noteStats, pageOption, requireLogin } from '../../shared/use-book'

const store = useBookStore()
const bookId = ref('')
const tree = ref<BookNode[]>([])
const loading = ref(true)
const error = ref('')
const filter = ref<'all' | 'chapter' | 'image' | 'audio'>('all')

const book = computed(() => tree.value.find(node => node.id === bookId.value))
const content = computed(() => parseContent(book.value))

const notes = computed(() => tree.value
  .filter(node => node.parentId === bookId.value && node.nodeType === 'note')
  .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '') || (a.sortOrder ?? 0) - (b.sortOrder ?? 0)))

/** 排序：最新 / 最早 / 按章节。 */
const sortLabels = ['最新 ↓', '最早 ↑', '按章节']
const sortIndex = ref(0)

/** 排序切换：0 最新 / 1 最早 / 2 按章节。 */
function setSort(index: number) {
  sortIndex.value = index
}
/** 当前选中的章节（空串表示全部）。 */
const activeChapter = ref('')

/** 感悟里出现过的章节，按出现顺序去重。 */
const chapters = computed(() => {
  const names: string[] = []
  for (const note of notes.value) {
    const chapter = statsOf(note).chapter
    if (chapter && !names.includes(chapter)) names.push(chapter)
  }
  return names
})

/** 章节筛选条：全部 + 各章节。 */
const chapterFilters = computed(() => ['', ...chapters.value])

/** 同一筛选按钮再点一次取消，回到全部。 */
function toggleFilter(kind: 'image' | 'audio') {
  filter.value = filter.value === kind ? 'all' : kind
}

const visibleNotes = computed(() => {
  const list = notes.value.filter(note => {
    if (filter.value === 'image' && statsOf(note).images === 0) return false
    if (filter.value === 'audio' && statsOf(note).audios === 0) return false
    if (activeChapter.value && statsOf(note).chapter !== activeChapter.value) return false
    return true
  })
  const copy = [...list]
  if (sortIndex.value === 1) {
    copy.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))
  } else if (sortIndex.value === 2) {
    copy.sort((a, b) => (statsOf(a).chapter || '未分章节').localeCompare(statsOf(b).chapter || '未分章节', 'zh', { numeric: true }))
  }
  return copy
})

const imageCount = computed(() => notes.value.filter(note => statsOf(note).images > 0).length)
const audioCount = computed(() => notes.value.filter(note => statsOf(note).audios > 0).length)

/** 书目信息一行：作者 · 出版社 · 年份。 */
const metaLine = computed(() => {
  const parts = [content.value.author, content.value.publisher, content.value.year].filter(Boolean)
  return parts.length ? parts.join(' · ') : '未填写书目信息'
})

const tags = computed(() => (Array.isArray(content.value.tags) ? content.value.tags : []))

function statsOf(note: BookNode) {
  return noteStats(note)
}

/** 感悟下的备注总数（含所有层级的子备注）。 */
function remarkCountOf(note: BookNode) {
  return note.childCount ?? 0
}

function openNote(note: BookNode) {
  uni.navigateTo({ url: `${ROUTES.note}?id=${note.id}` })
}

function editBook() {
  if (book.value) uni.navigateTo({ url: `${ROUTES.bookEdit}?id=${book.value.id}` })
}

function writeNote() {
  uni.navigateTo({ url: `${ROUTES.noteEdit}?parentId=${bookId.value}` })
}

async function load() {
  if (!store.token.value) return
  loading.value = true
  error.value = ''
  try {
    tree.value = await fetchNodePage(bookId.value, rows => { tree.value = rows; loading.value = false })
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '加载失败'
  } finally {
    loading.value = false
  }
}

onLoad(options => {
  bookId.value = pageOption('id', (options?.id as string) || '')
  if (requireLogin()) {
    if (bookId.value) uni.setStorageSync('book-last-read:' + store.account.value + ':' + bookId.value, Date.now())
    void load()
  }
})
onShow(() => {
  if (store.token.value) void load()
})
</script>

<style scoped>
.scroll.mobile-book-scroll { padding: 0; }
.mobile-readhead { padding: 23px 16px; background: #e7e9dc; border-radius: 15px; display: flex; align-items: center; gap: 18px; margin-bottom: 12px; }
.mobile-readhead :deep(.mobile-cover) { width: 65px; height: 94px; }
.mobile-readhead .grow { min-width: 0; }
.mobile-book-title { display: block; margin: 3px 0; font: 600 25px/1.3 var(--serif); overflow-wrap: anywhere; }
.mobile-book-intro { display: block; margin: 8px 0; }
.mobile-filter, .mobile-filter-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
.mobile-filter-bar { justify-content: space-between; margin: 9px 0; }
.mobile-filter .mobile-quiet { color: var(--ink-900); }
.mobile-filter .mobile-quiet[aria-pressed='true'] { background: #263b3b; color: #fff; }
.theme-dark .mobile-readhead { background: #37443a; }
</style>

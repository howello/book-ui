<template>
  <AppPage :loading="loading" skeleton="shelf" :shelf-columns="perRow" :title="searchOpen ? '搜索书架' : '我的书架'" :show-nav="true" :back="searchOpen" :before-back="closeSearch">
    <template #action>
      <button
        class="act-text icon-btn search-toggle"
        aria-label="搜索书架"
        :aria-expanded="searchOpen"
        :disabled="loading"
        @click="searchOpen = !searchOpen"
      >
        <AppIcon name="search" :size="20" />
      </button>
    </template>

    <NodeSearch v-model="searchOpen" />

    <scroll-view v-show="!searchOpen" class="scroll" scroll-y>
      <view class="mobile-content">
        <view class="shelf-heading">
          <text class="mobile-muted">{{ statsText }}</text>
          <button class="shelf-new" aria-label="新建分类或书本" @click="openCreate">＋</button>
        </view>
        <view v-if="recentBook" class="shelf-hero">
          <view class="shelf-copy">
            <text class="shelf-eyebrow">上次记录</text>
            <text class="shelf-hero-title">{{ recentBook.title }}</text>
            <text class="shelf-hero-meta">{{ shelfBookMeta(recentBook, parseContent(recentBook).author) }}</text>
            <button class="shelf-resume" @click="resumeNote">续写感悟　↗</button>
          </view>
          <ShelfCover :node="recentBook" />
        </view>
        <view v-if="error" class="error-tip">{{ error }}</view>
        <view class="mobile-section"><text>书架分类</text><SortMenu :options="sortLabels" :index="sortIndex" @change="setSort" /></view>
        <view v-if="!categories.length && !error" class="empty"><text>还没有分类，先建一个吧</text></view>
        <view class="mobile-grid">
          <button v-for="(node, index) in categories" :key="node.id" class="mobile-collection" :style="collectionStyle(index)"
            @click="openCategory(node)" @contextmenu.prevent="openMenu(node)"
            @touchstart="press.onTouchStart($event, () => openMenu(node))"
            @touchmove="press.onTouchMove" @touchend="press.onTouchEnd" @touchcancel="press.onTouchEnd">
            <AppImage v-if="coverImage(node)" class="mobile-mini" :src="coverImage(node)" mode="aspectFill" />
            <view v-else class="mobile-mini" />
            <view><text class="mobile-label">{{ node.title }}</text><text class="mobile-meta">{{ countsOf(node).children }} 项内容</text></view>
          </button>
        </view>
        <view class="mobile-section"><text>架上书本</text></view>
        <button v-for="book in shelfBooks" :key="book.id" class="mobile-row" @click="openBook(book)">
          <AppImage v-if="coverImage(book)" class="mobile-mini" :src="coverImage(book)" mode="aspectFill" />
          <view v-else class="mobile-mini" />
          <view class="grow"><text class="mobile-label">{{ book.title }}</text><text class="mobile-meta">{{ shelfBookMeta(book, parseContent(book).author) }}</text></view>
          <text class="mobile-arrow" aria-hidden="true">›</text>
        </button>
      </view>
    </scroll-view>

    <template #footer><AppTabbar current="shelf" /></template>

    <!-- 分类长按菜单 -->
    <AppSheet v-model="menuOpen" :title="menuNode?.title || '分类'" subtitle="分类自身的操作">
      <button class="btn line sheet-btn" @click="editCategory">
        <AppIcon name="edit" :size="13" />编辑分类
      </button>
      <button class="btn line sheet-btn" @click="openSubcategoryForm">
        <AppIcon name="layers" :size="13" />新建子分类
      </button>
      <button class="btn line sheet-btn danger" @click="removeCategory">
        <AppIcon name="trash" :size="13" />删除分类
      </button>
    </AppSheet>

    <!-- 新建分类抽屉 -->
    <AppToast />
</AppPage>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onBackPress, onHide, onLoad, onShow } from '@dcloudio/uni-app'
import AppPage from '../../components/AppPage.vue'
import AppToast from '../../components/AppToast.vue'
import AppTabbar from '../../components/AppTabbar.vue'
import AppIcon from '../../components/AppIcon.vue'
import AppImage from '../../components/AppImage.vue'
import AppSheet from '../../components/AppSheet.vue'
import NodeSearch from '../../components/NodeSearch.vue'
import SortMenu from '../../components/SortMenu.vue'
import ShelfCover from '../../components/ShelfCover.vue'
import { collectionStyle, lastWrittenBook, shelfBookMeta } from '../../shared/reading-shelf'
import { coverImage } from '../../shared/covers'
import { bookStoragePrefix } from '../../api-env'
import { ROUTES } from '../../shared/navigation'
import { fetchNode, fetchShelfStats, readCachedBooks, readCachedNodes, refreshNodes, removeNode, request, useBookStore } from '../../shared/store'
import type { BookNode } from '../../shared/types'
import { parseContent } from '../../shared/types'
import { requireLogin } from '../../shared/use-book'
import { toast as showToast } from '../../shared/toast'
import { usePerRow } from '../../shared/use-per-row'
import { useLongPress } from '../../shared/use-longpress'

const store = useBookStore()
const tree = ref<BookNode[]>([])
const loading = ref(true)
const searchOpen = ref(false)
const error = ref('')

/** 搜索打开时，返回键先关闭搜索并回到书架。 */
function closeSearch() {
  if (!searchOpen.value) return true
  searchOpen.value = false
  return false
}

onBackPress(() => searchOpen.value ? !closeSearch() : false)
const menuOpen = ref(false)
const menuNode = ref<BookNode>()
const perRow = usePerRow()
const press = useLongPress()
const shelfBooks = ref<BookNode[]>([])
const recentBook = ref<BookNode>()
let booksOwner = ''

/** 使用现有树接口加载书本索引，正文仍按需加载。 */
async function refreshBooks(owner: string, active: () => boolean) {
  if (booksOwner !== owner) {
    shelfBooks.value = []
    recentBook.value = undefined
    booksOwner = owner
  }
  const cached = await readCachedBooks(owner).catch(() => [])
  if (!active()) return
  const cachedById = new Map(cached.map(book => [book.id, book]))
  let books = shelfBooks.value.length ? shelfBooks.value : cached
  try {
    const rows = await request<BookNode[]>('/book/nodes?tree=true')
    if (!active()) return
    books = rows.filter(node => node.nodeType === 'book').map(node => {
      const previous = cachedById.get(node.id)
      return previous ? { ...previous, ...node, contentJson: node.contentJson || previous.contentJson } : node
    })
  } catch {
    if (!active()) return
  }
  const lastId = lastWrittenBook(owner)
  const latest = books.find(node => node.id === lastId) || books[0]
  if (!latest && !lastId) {
    shelfBooks.value = books
    recentBook.value = undefined
    return
  }
  const detail = await fetchNode(latest?.id || lastId).catch(() => latest)
  if (!active()) return
  recentBook.value = detail?.nodeType === 'book' ? detail : undefined
  shelfBooks.value = recentBook.value
    ? [recentBook.value, ...books.filter(node => node.id !== recentBook.value?.id)]
    : books
}

/** 进入书本详情。 */
function openBook(book: BookNode) {
  uni.navigateTo({ url: `${ROUTES.book}?id=${encodeURIComponent(book.id)}` })
}

/** 为上次记录的书本继续添加感悟。 */
function resumeNote() {
  if (recentBook.value) uni.navigateTo({ url: `${ROUTES.noteEdit}?parentId=${encodeURIComponent(recentBook.value.id)}` })
}

/** 分类排序方式：时间 / 数量 / 名称。 */
const sortLabels = ['按时间', '按数量', '按名称']
const sortStorageKey = bookStoragePrefix + '-shelf-sort'
/**
 * 排序索引：0 时间 / 1 数量 / 2 名称。
 * 默认按数量；uni 读不到时返回空串，需显式判断，不能直接 Number()。
 */
const savedSort = uni.getStorageSync(sortStorageKey)
const sortIndex = ref(savedSort === '' || savedSort == null ? 1 : Number(savedSort))

/** 切换排序方式并记住选择。 */
function setSort(index: number) {
  sortIndex.value = index
  uni.setStorageSync(sortStorageKey, index)
}

/** 分类下书本数量（排序用）。 */
function bookCountOf(node: BookNode) {
  return node.childCount || 0
}

/**
 * 分类列表，按当前排序方式排好。
 *
 * - 按时间：更新时间倒序（最近改过的在前）
 * - 按数量：书本数量倒序（多的在前），相同按名称
 * - 按名称：中文拼音序
 */
const categories = computed(() => {
  const list = tree.value.filter(node => node.nodeType === 'category' && !node.parentId)
  return [...list].sort((a, b) => {
    if (sortIndex.value === 1) {
      return bookCountOf(b) - bookCountOf(a) || a.title.localeCompare(b.title, 'zh')
    }
    if (sortIndex.value === 2) {
      return a.title.localeCompare(b.title, 'zh')
    }
    // 按时间：updatedAt 缺失时回退 createdAt
    const ta = a.updatedAt || a.createdAt || ''
    const tb = b.updatedAt || b.createdAt || ''
    return tb.localeCompare(ta) || a.title.localeCompare(b.title, 'zh')
  })
})

/** 顶部统计：N 个分类 · M 本书 · 本周记了 K 条。 */
const stats = ref({ categories: 0, books: 0, notes: 0, weekNotes: 0 })
const statsText = computed(() => `${stats.value.categories} 个分类 · ${stats.value.books} 本书 · ${stats.value.notes} 条感悟`)

/** 分类直接包含的节点数量。 */
function countsOf(node: BookNode) {
  return { children: node.childCount || 0 }
}

function toast(message: string) {
  showToast(message)
}

function openSubcategoryForm() {
  const node = menuNode.value
  menuOpen.value = false
  if (node) uni.navigateTo({ url: `${ROUTES.create}?kind=category&parentId=${node.id}` })
}

function openCategory(node: BookNode) {
  // 刚触发过长按时，这次点击不跳转
  if (press.consumeLongPress()) return
  uni.navigateTo({ url: `${ROUTES.category}?id=${node.id}` })
}

function openMenu(node: BookNode) {
  menuNode.value = node
  menuOpen.value = true
}

function openCreate() {
  uni.navigateTo({ url: ROUTES.create + '?kind=category' })
}

function editCategory() {
  const node = menuNode.value
  menuOpen.value = false
  if (node) uni.navigateTo({ url: `${ROUTES.categoryEdit}?id=${node.id}` })
}

async function removeCategory() {
  const node = menuNode.value
  menuOpen.value = false
  if (!node) return
  const counts = countsOf(node)
  const confirmed = await new Promise<boolean>(resolve => {
    uni.showModal({
      title: `删除「${node.title}」？`,
      content: counts.children ? '此分类内的所有子分类、书籍和感悟会一并删除' : '删除后无法恢复',
      confirmText: '确认删除',
      success: result => resolve(result.confirm),
      fail: () => resolve(false)
    })
  })
  if (!confirmed) return
  try {
    await removeNode(node.id)
    toast('已删除')
    await refreshing
    await load()
  } catch (failure) {
    toast(failure instanceof Error ? failure.message : '删除失败')
  }
}

let loadedFor: string | undefined
let refreshing: Promise<void> | undefined

function load() {
  if (!refreshing) refreshing = refreshShelf().finally(() => { refreshing = undefined })
  return refreshing
}

async function refreshShelf() {
  const token = store.token.value
  const owner = store.account.value
  if (!token) return
  const currentSession = () => token === store.token.value && owner === store.account.value
  const cached = await readCachedNodes()
  if (!currentSession()) return
  if (cached !== undefined) {
    tree.value = cached
    loadedFor = owner
  } else if (loadedFor !== owner) {
    tree.value = []
  }
  loading.value = loadedFor !== owner
  error.value = ''
  void refreshBooks(owner, currentSession)
  try {
    const fresh = await refreshNodes()
    if (currentSession()) {
      tree.value = fresh
      loadedFor = owner
      void fetchShelfStats(value => { if (currentSession()) stats.value = value }).then(value => {
        if (currentSession()) stats.value = value
      }).catch(() => undefined)
    }
  } catch (failure) {
    if (currentSession() && loadedFor !== owner) {
      error.value = failure instanceof Error ? failure.message : '加载失败'
    }
  } finally {
    if (!currentSession()) {
      tree.value = []
      loadedFor = undefined
      requireLogin()
    }
    loading.value = false
  }
}

onLoad(() => {
  if (requireLogin()) void load()
})
onShow(() => {
  if (store.token.value) void load()
})
onHide(() => { searchOpen.value = false })
</script>

<style scoped>
.search-toggle { z-index: 9; }
</style>

<template>
  <view v-if="open" class="node-search">
    <view class="search-dismiss" aria-hidden="true" @click="close" />
    <view class="search-popup">
      <view class="search-field">
        <AppIcon name="search" :size="17" />
        <input
          :key="inputVersion"
          class="search-input"
          :value="query"
          type="text"
          placeholder="搜索书名、分类或感悟"
          aria-label="搜索节点名称"
          :focus="inputVersion === 0"
          :maxlength="200"
          confirm-type="search"
          @input="onInput"
          @confirm="submit"
          @keydown.esc="close"
        />
        <button v-if="query" class="search-clear" aria-label="清空搜索词" @click="replaceInput('')">
          <AppIcon name="close" :size="16" />
        </button>
      </view>

      <view class="search-dropdown">
        <template v-if="!query.trim()">
          <view class="search-heading">
            <text>搜索历史</text>
            <button v-if="history.length" class="text-button" @click="clearHistory">清空历史</button>
          </view>
          <view v-if="!history.length" class="search-status">暂无搜索历史</view>
          <button v-for="word in history" :key="word" class="search-row history-row" @click="repeat(word)">
            <AppIcon name="search" :size="14" />
            <text>{{ word }}</text>
          </button>
        </template>
        <view v-else-if="loading" class="search-status" role="status">正在搜索…</view>
        <view v-else-if="error" class="search-status" role="status">
          <text>{{ error }}</text>
          <button class="text-button" @click="setQuery(query, true)">重试</button>
        </view>
        <view v-else-if="!results.length" class="search-status" role="status">没有找到匹配的节点</view>
        <button v-for="result in results" :key="result.id" class="search-row result-row" @click="openResult(result)">
          <view class="result-heading">
            <AppIcon :name="iconOfType(result.nodeType)" :size="15" />
            <text class="result-title">{{ result.title }}</text>
            <text class="result-type">{{ TYPE_NAMES[result.nodeType] }}</text>
          </view>
          <text class="result-path">{{ result.path ? ['我的书架', ...result.path].join(' / ') : '完整路径暂不可用' }}</text>
        </button>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { bookStoragePrefix } from '../api-env'
import { routeForNode } from '../shared/navigation'
import { iconOfType, searchNodes, TYPE_NAMES, useBookStore, type NodeSearchResult } from '../shared/store'

const { account } = useBookStore()
const historyKey = computed(() => account.value ? bookStoragePrefix + '-search-history:' + account.value : '')
const history = ref<string[]>([])
const query = ref('')
const inputVersion = ref(0)
const open = defineModel<boolean>({ required: true })
const loading = ref(false)
const error = ref('')
const results = ref<NodeSearchResult[]>([])
let timer: ReturnType<typeof setTimeout> | undefined
let searchVersion = 0

/** 作废旧查询，避免切词或关闭后显示迟到的结果。 */
function cancelSearch() {
  clearTimeout(timer)
  timer = undefined
  searchVersion++
}

/** 关闭书架上的搜索浮层。 */
function close() {
  open.value = false
}

/** 回到空输入状态并作废旧的请求。 */
function reset() {
  cancelSearch()
  inputVersion.value = 0
  query.value = ''
  results.value = []
  loading.value = false
  error.value = ''
}

/** 发起当前词的搜索并更新下拉状态。 */
async function runSearch(word: string, version: number) {
  const current = () => version === searchVersion
  try {
    const matches = await searchNodes(word, current)
    if (current()) results.value = matches
  } catch (failure) {
    if (current()) error.value = failure instanceof Error ? failure.message : '搜索失败'
  } finally {
    if (current()) loading.value = false
  }
}

/** 输入时防抖，明确选择历史或提交时立即搜索。 */
function setQuery(value: string, immediate = false) {
  if (!open.value) return
  cancelSearch()
  query.value = value
  results.value = []
  error.value = ''
  const word = value.trim()
  loading.value = Boolean(word)
  if (!word) return
  const version = searchVersion
  if (immediate) {
    void runSearch(word, version)
  } else {
    timer = setTimeout(() => {
      timer = undefined
      void runSearch(word, version)
    }, 250)
  }
}

/** 读取 uni-app 输入事件中的文本。 */
function onInput(event: Event) {
  const { detail } = event as CustomEvent<{ value: string }>
  setQuery(detail.value)
}

/** 重建输入框，让立即重新输入时读到清空或回填后的文本。 */
function replaceInput(value: string) {
  inputVersion.value++
  setQuery(value, true)
}

/** 将已提交的关键词去重并放到历史首位。 */
function remember(word: string) {
  if (!word || !historyKey.value) return
  history.value = [word, ...history.value.filter(item => item.toLowerCase() !== word.toLowerCase())].slice(0, 20)
  uni.setStorageSync(historyKey.value, history.value)
}

/** 提交当前输入并保存历史。 */
function submit(event: Event) {
  const { detail } = event as CustomEvent<{ value: string }>
  const value = detail.value
  remember(value.trim())
  if (value !== query.value || timer !== undefined || error.value) setQuery(value, true)
}

/** 重新查询选中的历史关键词。 */
function repeat(word: string) {
  remember(word)
  replaceInput(word)
}

/** 清理当前账号在本机保存的搜索历史。 */
function clearHistory() {
  if (historyKey.value) uni.removeStorageSync(historyKey.value)
  history.value = []
}

/** 保存关键词并打开对应类型的节点详情。 */
function openResult(result: NodeSearchResult) {
  remember(query.value.trim())
  close()
  uni.navigateTo({ url: routeForNode(result) })
}

watch(open, (visible) => {
  if (!visible) {
    reset()
    return
  }
  const saved = historyKey.value ? uni.getStorageSync(historyKey.value) : []
  history.value = Array.isArray(saved) ? saved : []
})
watch(account, close, { flush: 'sync' })
onBeforeUnmount(cancelSearch)
</script>

<style scoped>
.node-search { position: relative; flex: 0 0 0; z-index: 8; margin: 0 15px; }
.search-dismiss { position: fixed; inset: 0; }
.search-popup { position: absolute; top: 2px; inset-inline: 0; }
.search-field {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 40px;
  padding: 0 10px 0 12px;
  border: 1px solid var(--wood-500);
  border-radius: 10px;
  color: var(--ink-500);
  background: var(--surface);
}
.search-input { flex: 1; min-width: 0; height: 40px; font-size: 14px; color: var(--ink-900); }
.search-clear, .text-button, .search-row {
  margin: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  line-height: 1.4;
}
.search-clear::after, .text-button::after, .search-row::after { border: 0; }
.search-clear { display: grid; place-items: center; width: 30px; height: 34px; padding: 0; color: var(--ink-500); }
.search-dropdown {
  position: absolute;
  top: calc(100% + 4px);
  inset-inline: 0;
  max-height: min(45vh, 340px);
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: 0 8px 20px rgba(26, 20, 14, .14);
}
.search-heading, .search-status { padding: 10px 12px; color: var(--ink-500); font-size: 12px; }
.search-heading, .search-status, .result-heading { display: flex; align-items: center; gap: 9px; }
.search-heading { justify-content: space-between; }
.text-button { width: auto; padding: 4px 0; color: var(--wood-700); font-size: 12px; }
.search-row { width: 100%; padding: 9px 12px; text-align: left; color: var(--ink-900); font-size: 14px; }
.search-row + .search-row { border-top: 1px solid var(--line); }
.history-row { display: flex; align-items: center; gap: 9px; overflow-wrap: anywhere; }
.result-heading { align-items: baseline; }
.result-title, .result-path { overflow-wrap: anywhere; }
.result-title { flex: 1; min-width: 0; font-weight: 600; }
.result-type { flex-shrink: 0; color: var(--wood-700); font-size: 12px; }
.result-path { display: block; margin: 4px 0 0 24px; color: var(--ink-500); font-size: 12px; }

.node-search { flex: 1 1 auto; min-height: 0; margin: 0; padding: 18px 19px; box-sizing: border-box; overflow-y: auto; }
.search-dismiss { display: none; }
.search-popup { position: relative; inset: auto; }
.search-field { box-sizing: border-box; min-height: 46px; padding: 0 13px; border: 1px solid var(--line-strong); border-radius: 9px; background: var(--surface-2); box-shadow: none; }
.search-input { font-size: 16px; }
.search-dropdown { margin-top: 14px; max-height: none; overflow: visible; border: 0; background: transparent; box-shadow: none; padding: 0; }
.search-row { min-height: 61px; padding: 11px 4px; border-bottom: 1px solid var(--line); }
.search-row + .search-row { border-top: 0; }
</style>

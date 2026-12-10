import { readCache, writeCache } from './cache-db'
import type { BookNode } from './types'

/** 上次记录书本快照的本地键；缓存库本身已按部署环境与账号隔离。 */
const lastBookKey = (owner: string) => 'reading-last-book:' + owner

const tones = [
  ['#e4e9dc', '#627353'],
  ['#f2ddd2', '#a75c40'],
  ['#e0e7ea', '#546f7c'],
  ['#efe6cc', '#ad8744']
]

/** 书架分类配色和依次浮现的延时。 */
export function collectionStyle(index: number) {
  const [tint, cloth] = tones[index % tones.length]
  return { '--shelf-tint': tint, '--shelf-cloth': cloth, '--shelf-delay': Math.min(index, 5) * 40 + 'ms' }
}

/** 读取当前设备上该账号最后保存感悟的书本。 */
export function lastWrittenBook(account: string): string {
  const id = uni.getStorageSync('book-last-written:' + account)
  return typeof id === 'string' ? id : ''
}

/** 记录已写入本机同步队列的感悟所属书本。 */
export function rememberWrittenBook(account: string, bookId: string) {
  try {
    uni.setStorageSync('book-last-written:' + account, bookId)
  } catch {
    // 感悟已保存，快捷入口写入失败不影响同步。
  }
}

/** 读取上次记录的完整书本快照，App 走 SQLite、H5 走 IndexedDB。 */
export function readLastBook(owner: string): Promise<BookNode | undefined> {
  if (!owner) return Promise.resolve(undefined)
  return readCache<BookNode>(lastBookKey(owner)).catch(() => undefined)
}

/**
 * 把上次记录的书本快照写入本机，供首页离线回显。
 *
 * <p>不同页面拿到的书本字段完整度不同（面包屑只有基础字段、书架列表有感悟条数），
 * 这里与已有快照合并，避免较简的写入把已有正文或计数覆盖成空。</p>
 */
export async function rememberLastBook(owner: string, book?: BookNode | null) {
  if (!owner || book?.nodeType !== 'book') return
  // 传入的可能是 Vue 响应式代理，IndexedDB 无法结构化克隆，先转成普通对象
  const plain = JSON.parse(JSON.stringify(book)) as BookNode
  const previous = await readLastBook(owner)
  // 换成另一本书时不能沿用旧快照的正文
  const existing = previous?.id === plain.id ? previous : undefined
  const merged: BookNode = {
    ...existing,
    ...plain,
    contentJson: plain.contentJson ?? existing?.contentJson ?? null,
    childCount: plain.childCount ?? existing?.childCount
  }
  await writeCache(lastBookKey(owner), merged).catch(() => undefined)
}

/** 清理上次记录的书本快照，跟随「清理本地缓存」一起执行。 */
export async function clearLastBook(owner: string) {
  if (!owner) return
  await writeCache(lastBookKey(owner), undefined).catch(() => undefined)
}

/** 书架行的作者和感悟数量。 */
export function shelfBookMeta(book: BookNode, author?: string) {
  return [author, (book.childCount || 0) + ' 条感悟'].filter(Boolean).join(' · ')
}

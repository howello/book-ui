import type { BookNode } from './types'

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

/** 书架行的作者和感悟数量。 */
export function shelfBookMeta(book: BookNode, author?: string) {
  return [author, (book.childCount || 0) + ' 条感悟'].filter(Boolean).join(' · ')
}

import request from './request'

function unwrap(response) {
  if (!response || response.code !== 1) {
    throw new Error(response?.message || '请求失败')
  }
  return response.data
}

/** 馆藏检索：keyword 为空时返回全部馆藏 */
export async function listBooks(params = {}) {
  const response = await request.get('/library/books', { params })
  return unwrap(response)
}

/** 个性化推荐，返回 { books, strategy } */
export async function getRecommendations(limit = 6) {
  const response = await request.get('/library/recommend', { params: { limit } })
  return unwrap(response)
}

export async function listCurrentLoans() {
  return unwrap(await request.get('/library/loans/current'))
}

export async function listLoanHistory() {
  return unwrap(await request.get('/library/loans/history'))
}

export async function borrowBook(bookId) {
  return unwrap(await request.post(`/library/books/${bookId}/borrow`))
}

export async function renewLoan(loanId) {
  return unwrap(await request.post(`/library/loans/${loanId}/renew`))
}

export async function returnLoan(loanId) {
  return unwrap(await request.post(`/library/loans/${loanId}/return`))
}

/**
 * 上报一条埋点事件：action 为 click 或 like（like 为点赞开关）。
 *
 * 埋点三件套（答辩要讲的就是这三个字段）：
 *  - eventId：前端生成一次会话内唯一的 UUID，后端靠它做幂等，重复上报只落一行
 *  - source ：用户是在哪个位置点的：recommend（推荐位）/ list（检索与榜单）/ detail（详情页）
 *  - occurredAt：点击发生的毫秒时间戳，用于算「点击 → 落库」的延迟
 *
 * 接口只入队、不写库，返回 status=QUEUED 表示已被消息队列接收。
 */
export async function recordBehavior(bookId, action, { source = 'list', eventId } = {}) {
  const payload = {
    bookId,
    action,
    source,
    eventId: eventId || createEventId(),
    occurredAt: Date.now(),
  }
  const response = await request.post('/library/behaviors', payload)
  return unwrap(response)
}

/** 生成埋点幂等键：优先用浏览器原生 randomUUID */
export function createEventId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `evt-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`
}

/** 行为统计，用于演示或答辩说明 */
export async function getLibraryStats() {
  const response = await request.get('/library/stats')
  return unwrap(response)
}

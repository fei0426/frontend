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

/** 记录行为：action 为 click 或 like（like 为点赞开关） */
export async function recordBehavior(bookId, action) {
  const response = await request.post('/library/behaviors', { bookId, action })
  return unwrap(response)
}

/** 行为统计，用于演示或答辩说明 */
export async function getLibraryStats() {
  const response = await request.get('/library/stats')
  return unwrap(response)
}

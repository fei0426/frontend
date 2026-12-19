import request from './request'

/**
 * 失物招领 AI 图像匹配接口。
 *
 * 后端异步生成向量并匹配，所以这里的每个调用都要允许失败：
 * 匹配服务不可用时只是「相似物品」区域降级，不能影响物品浏览、评论和聊天。
 * 所有请求都带 silent:true，避免 404/超时在页面右上角连弹错误提示。
 */
function unwrap(response) {
  if (!response || response.code !== 1) {
    throw new Error(response?.message || '请求失败')
  }
  return response.data
}

const SILENT = { silent: true }

/** 置信度：兼容 1/2/3 数值和 HIGH/RECOMMEND/LOW 字符串两种返回 */
function normalizeConfidence(value) {
  if (value === 1 || value === 'HIGH' || value === 'high') return 'HIGH'
  if (value === 2 || value === 'RECOMMEND' || value === 'recommend') return 'RECOMMEND'
  return 'LOW'
}

/** 匹配状态：兼容 0..3 数值和 NEW/CONFIRMED 等字符串 */
function normalizeMatchStatus(value) {
  if (value === 1 || value === 'VIEWED') return 'VIEWED'
  if (value === 2 || value === 'CONFIRMED') return 'CONFIRMED'
  if (value === 3 || value === 'REJECTED') return 'REJECTED'
  return 'NEW'
}

/**
 * 字段适配：交付说明里的 MatchVO 与设计稿的候选结构字段名不完全一致，
 * 这里统一收敛成设计稿的字段，组件只认一套。
 */
function normalizeRoute(raw, candidateItemId) {
  // 后端返回 /lostfound/items/4；前端路由是 /lostfound/4
  if (candidateItemId != null) {
    return `/lostfound/${candidateItemId}`
  }
  if (!raw) return ''
  return String(raw).replace('/lostfound/items/', '/lostfound/')
}

function normalizeMatch(raw = {}) {
  const similarity = Number(raw.similarity ?? raw.similarityScore ?? 0)
  return {
    matchId: raw.matchId ?? raw.id,
    candidateItemId: raw.candidateItemId,
    candidateTitle: raw.candidateTitle ?? raw.title ?? '未命名物品',
    candidateImageUrl: raw.candidateImageUrl ?? raw.imageUrl ?? '',
    categoryCode: raw.categoryCode,
    categoryName: raw.categoryName ?? '',
    place: raw.place ?? raw.candidatePlace ?? '',
    happenDate: raw.happenDate ?? raw.candidateHappenDate ?? '',
    similarity,
    similarityText: `${(similarity * 100).toFixed(0)}%`,
    confidenceLevel: normalizeConfidence(raw.confidenceLevel),
    matchStatus: normalizeMatchStatus(raw.matchStatus),
    candidateRoute: normalizeRoute(raw.candidateRoute, raw.candidateItemId),
    canFeedback: raw.canFeedback ?? raw.sourceMine ?? false,
    createTime: raw.createTime || ''
  }
}

/**
 * 把后端匹配状态转换成前端展示状态。
 *
 * 后端的 READY 表示“向量和匹配计算已经完成”，不代表一定存在高/推荐置信度候选。
 * 当 READY 且结果数为 0 时，应该进入 NO_MATCH 正常空状态，不能落入异常分支。
 */
export function resolveMatchingStatus(serverStatus, matches = []) {
  const count = Array.isArray(matches) ? matches.length : 0
  if (serverStatus === 'READY' && count === 0) return 'NO_MATCH'
  if (serverStatus) return serverStatus
  return count ? 'READY' : null
}

function normalizeMatchList(data) {
  // 兼容两种返回：直接的数组，或 { matchingStatus, matches: [] }
  if (Array.isArray(data)) {
    const matches = data.map(normalizeMatch)
    return {
      // 数组返回无法表达「还在匹配中」，空结果交给组件按发布时间推断，
      // 这里不能直接定成 NO_MATCH，否则骨架屏永远不出现
      matchingStatus: resolveMatchingStatus(null, matches),
      matches
    }
  }
  const matches = (data?.matches || []).map(normalizeMatch)
  return {
    sourceItemId: data?.sourceItemId,
    matchingStatus: resolveMatchingStatus(data?.matchingStatus, matches),
    matches
  }
}

/** 某条物品的相似候选（只返回 HIGH / RECOMMEND） */
export async function getItemMatches(itemId) {
  const response = await request.get(`/lostfound/items/${itemId}/matches`, SILENT)
  return normalizeMatchList(unwrap(response))
}

/** 单条匹配详情 */
export async function getMatch(matchId) {
  const response = await request.get(`/lostfound/matches/${matchId}`, SILENT)
  return normalizeMatch(unwrap(response))
}

/** 确认 / 排除：feedback = CONFIRMED | REJECTED */
export async function submitMatchFeedback(matchId, feedback) {
  const response = await request.post(`/lostfound/matches/${matchId}/feedback`, { feedback })
  return normalizeMatch(unwrap(response) || {})
}

/** 通知分页列表 */
export async function listUserNotifications(params = { page: 1, size: 20 }) {
  const response = await request.get('/user/notifications', { ...SILENT, params })
  const data = unwrap(response) || {}
  return {
    list: (data.list || []).map((row) => ({
      id: row.id,
      type: row.type || row.notificationType || 'SYSTEM',
      title: row.title || '',
      content: row.content || '',
      read: !!row.read,
      createTime: row.createTime || '',
      payload: (() => {
        const payload = row.payload || {}
        // 通知里的 candidateRoute 同样是 /lostfound/items/x，统一成前端路由
        return {
          ...payload,
          candidateRoute: normalizeRoute(payload.candidateRoute, payload.candidateItemId)
        }
      })()
    })),
    total: data.total || 0,
    page: data.page || 1,
    size: data.size || 20,
    pages: data.pages || 1
  }
}

/** 未读数 */
export async function getUnreadNotificationCount() {
  const response = await request.get('/user/notifications/unread-count', SILENT)
  const data = unwrap(response) || {}
  return Number(data.unreadCount ?? data.count ?? 0)
}

/** 单条已读 */
export async function markNotificationRead(id) {
  const response = await request.post(`/user/notifications/${id}/read`, null, SILENT)
  return unwrap(response)
}

/** 全部已读 */
export async function markAllNotificationsRead() {
  const response = await request.post('/user/notifications/read-all', null, SILENT)
  return unwrap(response)
}

/** 管理员离线重匹配（历史数据回填 / 模型升级后重建） */
export async function rematchLostItems(limit = 50) {
  const response = await request.post(`/lostfound/ai/rematch?limit=${limit}`)
  return unwrap(response)
}

export const LOST_MATCH_TYPE = 'LOST_MATCH'

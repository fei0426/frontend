/**
 * 轻量行为埋点。
 *
 * <p>为什么不用 src/api/request.js：那个实例在响应拦截器里会把失败弹成 ElMessage，
 * 而埋点「失败就失败」，绝不能因为一条统计数据失败去打扰用户。
 * 所以这里单独用 fetch，静默失败。</p>
 *
 * <p>三个设计点：</p>
 * <ul>
 *   <li><b>批量</b>：事件先进内存队列，20 条或 900ms 触发一次，减少请求数；</li>
 *   <li><b>保活</b>：flush 用 {@code keepalive: true}，页面关闭/跳转时那一批也能发出去；</li>
 *   <li><b>去重</b>：同一目标 5 分钟内的同类行为只报一次，避免用户狂点刷新把热度刷上去。</li>
 * </ul>
 *
 * <p>未登录直接不上报：后端埋点接口要求 lost:item:list 权限，
 * 匿名请求只会制造一堆 401，反而污染监控。</p>
 */
const ENDPOINT = '/api/lostfound/behavior/batch'
const TOKEN_KEY = 'rbac_token'
const MAX_BATCH = 20
const MAX_QUEUE = 100
const FLUSH_DELAY = 900
const DEDUPE_MS = 5 * 60 * 1000

const queue = []
const recent = new Map()
let timer = null

function readToken() {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch (error) {
    return null
  }
}

/** 上报一条行为；payload 形如 { targetId, keyword, ext } */
export function track(eventType, payload = {}) {
  if (!eventType || !readToken()) return

  const targetId = payload.targetId || null
  if (targetId) {
    const key = `${eventType}:${targetId}`
    const last = recent.get(key) || 0
    if (Date.now() - last < DEDUPE_MS) return
    recent.set(key, Date.now())
  }

  queue.push({
    eventType,
    targetType: payload.targetType || (targetId ? 'lost-item' : null),
    targetId,
    keyword: payload.keyword || null,
    source: payload.source || 'web',
    ext: payload.ext || null
  })

  if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE)
  if (queue.length >= MAX_BATCH) {
    flushBehavior()
    return
  }
  if (!timer) {
    timer = setTimeout(flushBehavior, FLUSH_DELAY)
  }
}

export const trackView = (targetId) => track('view', { targetId })
export const trackClick = (targetId) => track('click', { targetId })
export const trackSearch = (keyword) => {
  const value = (keyword || '').trim()
  if (value) track('search', { keyword: value.slice(0, 64) })
}

/** 立即发送队列里的事件（页面隐藏/卸载时也会被调用） */
export function flushBehavior() {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  if (!queue.length) return
  const token = readToken()
  if (!token) {
    queue.length = 0
    return
  }
  const batch = queue.splice(0, MAX_BATCH)

  try {
    fetch(ENDPOINT, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(batch)
    }).catch(() => {
      // 静默失败：埋点是旁路，丢了不影响业务
    })
  } catch (error) {
    // fetch 本身不可用（极老浏览器）时直接丢弃，不做重试风暴
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushBehavior()
  })
  window.addEventListener('pagehide', flushBehavior)
}

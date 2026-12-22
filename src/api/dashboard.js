import request from './request'

function unwrap(res) {
  if (!res || res.code !== 1) throw new Error((res && res.message) || '数据加载失败')
  return res.data
}

/**
 * 运营大屏聚合数据。
 * 后端一次性返回全部指标，前端只按 30 秒轮询这一个接口，避免多接口数据口径不一致。
 */
export async function getDashboardOverview() {
  const res = await request.get('/dashboard/overview')
  return unwrap(res)
}

import request from './request'

function unwrap(res) {
  if (!res || res.code !== 1) throw new Error((res && res.message) || '请求失败')
  return res.data
}

/** 消息队列大屏主数据：连接状态、拓扑、计数、吞吐、最近事件 */
export async function getMqOverview() {
  const res = await request.get('/v1/mq/overview')
  return unwrap(res)
}

/** 一键发送演示消息（只走演示主题，不写业务数据） */
export async function sendMqDemo(count = 100) {
  const res = await request.post('/v1/mq/demo', null, { params: { count } })
  return unwrap(res)
}

/** 投递一个 N 秒后执行的延迟任务，用于现场演示延迟队列 */
export async function sendMqDelay(seconds = 10) {
  const res = await request.post('/v1/mq/delay', null, { params: { seconds } })
  return unwrap(res)
}
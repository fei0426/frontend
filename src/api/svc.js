import request from './request'

function unwrap(response) {
  if (!response || response.code !== 1) {
    throw new Error(response?.message || '请求失败')
  }
  return response.data
}

/** 服务事项目录（后端 svc_service_item，8 项） */
export async function listServiceItems() {
  const response = await request.get('/svc/items')
  return unwrap(response)
}

/** 提交申请：{ itemCode, form }，后端按事项 SLA 算 deadline 并落库 */
export async function submitApply(payload) {
  const response = await request.post('/svc/requests', payload)
  return unwrap(response)
}

/** 我的申请：返回 { requests, notifyCount }，request 里带 deadline 与 secondsLeft */
export async function listMyRequests() {
  const response = await request.get('/svc/requests')
  return unwrap(response)
}

/** 撤销申请：只有未终结的单据可撤销 */
export async function cancelRequest(id) {
  const response = await request.post(`/svc/requests/${id}/cancel`)
  return unwrap(response)
}

/** 我的通知（催办/超时/已提交） */
export async function listServiceNotifications() {
  const response = await request.get('/svc/notifications')
  return unwrap(response)
}

/** 管理端：手动触发一轮 SLA 扫描（演示与排障用，需 ADMIN 权限） */
export async function triggerSlaScan() {
  const response = await request.post('/svc/admin/scan')
  return unwrap(response)
}

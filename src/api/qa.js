import request from './request'
import { encryptQaQuery } from '../utils/qaCrypto'

function unwrap(response) {
  if (!response || response.code !== 1) {
    throw new Error(response?.message || '问答请求失败')
  }
  return response.data
}

export async function chatQa(payload) {
  // 智能问答问题在提交前加密，后端 @DecryptRequest 会在参数校验前解密。
  const query = await encryptQaQuery(payload?.query)
  return request.post('/chat', { ...payload, query }).then(unwrap)
}

export function listQaSessions() {
  return request.get('/qa/sessions').then(unwrap)
}

export function listQaMessages(sessionNo) {
  return request.get(`/qa/sessions/${sessionNo}/messages`).then(unwrap)
}

export function deleteQaSession(sessionNo) {
  return request.delete(`/qa/sessions/${sessionNo}`).then(unwrap)
}

export function submitQaFeedback(messageId, payload) {
  return request.post(`/qa/messages/${messageId}/feedback`, payload).then(unwrap)
}

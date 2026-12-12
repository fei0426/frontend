import request from './request'

function unwrap(response) {
  if (!response || response.code !== 1) {
    throw new Error(response?.message || '问答请求失败')
  }
  return response.data
}

export function chatQa(payload) {
  return request.post('/chat', payload).then(unwrap)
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

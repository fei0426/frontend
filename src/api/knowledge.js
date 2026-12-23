import request from './request'

function unwrap(response) {
  if (!response || response.code !== 1) {
    throw new Error(response?.message || '知识库请求失败')
  }
  return response.data
}

export const knowledgeCategories = [
  { code: 1, label: '规章制度' },
  { code: 2, label: '通知公告' },
  { code: 3, label: '常见问题' },
  { code: 4, label: '办事指南' }
]

export const knowledgeStatuses = [
  { code: 0, label: '草稿' },
  { code: 1, label: '待审核' },
  { code: 2, label: '已发布' }
]

export function listKnowledgeDocuments(params = {}) {
  return request.get('/v1/knowledge/documents', { params }).then(unwrap)
}

export function searchKnowledgeDocuments(params = {}) {
  return request.get('/v1/knowledge/search', { params }).then(unwrap)
}

export function getKnowledgeDocument(id) {
  return request.get(`/v1/knowledge/documents/${id}`).then(unwrap)
}

export function createKnowledgeDocument(formData) {
  return request.post('/v1/knowledge/documents', formData).then(unwrap)
}

export function updateKnowledgeDocument(id, formData) {
  return request.put(`/v1/knowledge/documents/${id}`, formData).then(unwrap)
}

export function downloadKnowledgeDocument(id) {
  return request.get(`/v1/knowledge/documents/${id}/download`, { responseType: 'blob' })
}

export function publishKnowledgeDocument(id) {
  return request.post(`/v1/knowledge/documents/${id}/publish`).then(unwrap)
}

export function rebuildKnowledgeChunks(id, tags = '') {
  return request.post(`/v1/knowledge/documents/${id}/rechunk`, null, {
    params: { tags }
  }).then(unwrap)
}

export function deleteKnowledgeDocument(id) {
  return request.delete(`/v1/knowledge/documents/${id}`).then(unwrap)
}

export function listKnowledgeChunks(id) {
  return request.get(`/v1/knowledge/documents/${id}/chunks`).then(unwrap)
}

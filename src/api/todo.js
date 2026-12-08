import request from './request'

function unwrap(res) {
  if (!res || res.code !== 1) throw new Error((res && res.message) || '请求失败')
  return res.data
}

/** 我的待办列表；includeDone=true 时连同已完成的一起返回 */
export async function listTodos(includeDone = false) {
  const res = await request.get('/v1/todos', { params: { includeDone } })
  return unwrap(res)
}

/** 新建待办：到点由延迟队列提醒 */
export async function createTodo(payload) {
  const res = await request.post('/v1/todos', payload)
  return unwrap(res)
}

/** 标记完成 */
export async function completeTodo(id) {
  const res = await request.post(`/v1/todos/${id}/complete`)
  return unwrap(res)
}

/** 删除待办（逻辑删除，到期的消息会被自动跳过） */
export async function removeTodo(id) {
  const res = await request.delete(`/v1/todos/${id}`)
  return unwrap(res)
}
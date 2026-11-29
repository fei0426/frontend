import request from './request'

/**
 * 失物招领实时聊天接口（消息发送走 WebSocket，这里只有读与建会话）。
 */

/** 某条失物信息下的公开消息；afterSeq 用于增量拉取 */
export async function fetchItemMessagesApi(itemId, afterSeq) {
  const response = await request.get(`/v1/lostfound/chat/items/${itemId}/messages`, {
    params: afterSeq ? { afterSeq } : {}
  })
  return response.data || []
}

/** 我参与过的物品交流列表 */
export async function fetchThreadsApi() {
  const response = await request.get('/v1/lostfound/chat/threads')
  return response.data || []
}

/** 我的私聊会话列表 */
export async function fetchConversationsApi() {
  const response = await request.get('/v1/lostfound/chat/conversations')
  return response.data || []
}

/** 创建或复用与某位用户的私聊会话 */
export async function createConversationApi(peerUserId, itemId) {
  const response = await request.post('/v1/lostfound/chat/conversations', {
    peerUserId,
    itemId: itemId || 0
  })
  return response.data || {}
}

/** 私聊历史消息；afterSeq 用于增量拉取 */
export async function fetchPrivateMessagesApi(conversationId, afterSeq) {
  const response = await request.get(
    `/v1/lostfound/chat/conversations/${conversationId}/messages`,
    { params: afterSeq ? { afterSeq } : {} }
  )
  return response.data || []
}

/** 总未读数（右下角悬浮入口角标） */
export async function fetchUnreadApi() {
  const response = await request.get('/v1/lostfound/chat/unread')
  return Number(response.data || 0)
}

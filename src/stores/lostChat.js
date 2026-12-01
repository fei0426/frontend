import { defineStore } from 'pinia'
import { ElMessage } from 'element-plus/es/components/message/index'

import { useAuthStore } from './auth'
import {
  fetchItemMessagesApi,
  fetchThreadsApi,
  fetchConversationsApi,
  createConversationApi,
  fetchPrivateMessagesApi,
  fetchUnreadApi
} from '../api/lostChat'

// WebSocket 实例与各类定时器放在 store 外部，避免被 Vue 响应式代理包裹
let socket = null
let socketToken = ''
let reconnectTimer = null
let heartbeatTimer = null
let manualClosed = false
let lastSocketMessageAt = 0

const MAX_RECONNECT_ATTEMPTS = 10
const HEARTBEAT_INTERVAL = 25000
const HEARTBEAT_TIMEOUT = 70000

/**
 * 失物招领实时聊天状态：
 * - 物品公开交流（按 itemId 隔离）与 1 对 1 私聊
 * - 会话内 seq 排序、断线增量补拉、未读与已读回执
 *
 * view 取值：threads（物品交流列表）/ item（某物品交流）/ private（私聊）
 */
export const useLostChatStore = defineStore('lost-chat', {
  state: () => ({
    visible: false,
    view: 'threads',
    connected: false,
    connecting: false,
    reconnectAttempt: 0,
    totalUnread: 0,
    threads: [],
    activeItem: null,
    // itemId -> 消息数组
    itemMessages: {},
    conversations: [],
    // conversationId -> 消息数组
    privateMessages: {},
    activeConversationId: null,
    // conversationId -> 对方已读到的 seq
    peerReadSeq: {},
    // 本地已上报的已读水位：p:conversationId / i:itemId
    readSeq: {}
  }),

  getters: {
    currentItemMessages: (state) => {
      if (!state.activeItem) return []
      return state.itemMessages[state.activeItem.id] || []
    },
    activeConversation: (state) =>
      state.conversations.find(
        (item) => String(item.conversationId) === String(state.activeConversationId)
      ) || null,
    currentPrivateMessages: (state) => {
      if (!state.activeConversationId) return []
      return state.privateMessages[state.activeConversationId] || []
    }
  },

  actions: {
    openPanel() {
      this.visible = true
      this.reconnectAttempt = 0
      this.connect()
      this.loadThreads()
      this.loadConversations()
      this.loadUnread()
      this.syncActiveView()
    },

    togglePanel() {
      if (this.visible) {
        this.visible = false
      } else {
        this.openPanel()
      }
    },

    closePanel() {
      this.visible = false
    },

    /** 打开某条失物信息的交流。 */
    openItemChat(item) {
      if (!item || !item.id) return
      this.activeItem = {
        id: item.id,
        title: item.title || `失物信息 #${item.id}`,
        convId: item.convId || null
      }
      this.activeConversationId = null
      this.view = 'item'
      this.visible = true
      this.reconnectAttempt = 0
      this.connect()
      this.subscribeItem(item.id)
      this.loadItemMessages(item.id)
    },

    selectThread(thread) {
      this.openItemChat({ id: thread.itemId, title: thread.itemTitle, convId: thread.convId })
    },

    /** 打开私聊会话列表（不自动选中某个会话）。 */
    openPrivateList() {
      if (this.view === 'private') {
        this.loadConversations()
        this.loadUnread()
        return
      }
      this.view = 'private'
      this.activeConversationId = null
      this.loadConversations()
      this.loadUnread()
    },

    /** 返回到物品交流列表。 */
    backToThreads() {
      this.view = 'threads'
      this.activeItem = null
      this.activeConversationId = null
      this.loadThreads()
      this.loadUnread()
    },

    /** 逐级返回：私聊 -> 物品交流 -> 物品列表。 */
    back() {
      if (this.view === 'private') {
        this.view = this.activeItem ? 'item' : 'threads'
        if (!this.activeItem) {
          this.loadThreads()
        }
        return
      }
      if (this.view === 'item') {
        this.backToThreads()
      }
    },

    connect() {
      const auth = useAuthStore()
      if (!auth.token) return

      // 账号切换 / 令牌刷新后，旧连接仍代表上一个用户，必须先丢弃
      if (socket && socketToken !== auth.token) {
        const stale = socket
        socket = null
        try {
          stale.close()
        } catch (e) {
          // 忽略关闭异常
        }
        this.connected = false
        this.connecting = false
      }
      if (socket || this.connecting) return

      manualClosed = false
      this.connecting = true
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
      const url = `${protocol}://${window.location.host}/api/ws/lostfound-chat?token=${encodeURIComponent(auth.token)}`

      let ws
      try {
        ws = new WebSocket(url)
      } catch (e) {
        this.connecting = false
        this.scheduleReconnect()
        return
      }
      socket = ws
      socketToken = auth.token

      ws.onopen = () => {
        if (socket !== ws) return
        this.connected = true
        this.connecting = false
        this.reconnectAttempt = 0
        startHeartbeat()
        this.loadThreads()
        this.loadConversations()
        this.loadUnread()
        this.syncActiveView()
      }

      ws.onmessage = (event) => {
        if (socket !== ws) return
        lastSocketMessageAt = Date.now()
        this.handleSocketMessage(event)
      }

      ws.onclose = () => {
        // 已被新连接替换时忽略旧连接的回调
        if (socket !== ws) return
        this.connected = false
        this.connecting = false
        socket = null
        socketToken = ''
        stopHeartbeat()
        this.markPendingFailed()
        if (!manualClosed) {
          this.scheduleReconnect()
        }
      }

      // 具体失败原因由 onclose 统一处理
      ws.onerror = () => {}
    },

    disconnect() {
      manualClosed = true
      stopHeartbeat()
      if (reconnectTimer) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      if (socket) {
        socket.close()
        socket = null
      }
      socketToken = ''
      this.connected = false
      this.connecting = false
    },

    /** 退出登录 / 切换账号时清空聊天状态，避免上一个账号的数据和连接残留。 */
    reset() {
      this.disconnect()
      this.visible = false
      this.view = 'threads'
      this.reconnectAttempt = 0
      this.totalUnread = 0
      this.threads = []
      this.activeItem = null
      this.itemMessages = {}
      this.conversations = []
      this.privateMessages = {}
      this.activeConversationId = null
      this.peerReadSeq = {}
      this.readSeq = {}
    },

    scheduleReconnect() {
      // 面板关闭后不再后台重连，重新打开时由 openPanel 触发
      if (manualClosed || reconnectTimer || !this.visible) return
      this.reconnectAttempt += 1
      if (this.reconnectAttempt > MAX_RECONNECT_ATTEMPTS) {
        return
      }
      const delay = Math.min(1000 * 2 ** (this.reconnectAttempt - 1), 30000)
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null
        this.connect()
      }, delay)
    },

    /** 重连后用本地最新 seq 增量补齐当前会话。 */
    syncActiveView() {
      if (this.view === 'item' && this.activeItem) {
        this.subscribeItem(this.activeItem.id)
        this.loadItemMessages(this.activeItem.id, maxSeq(this.itemMessages[this.activeItem.id]))
      } else if (this.view === 'private' && this.activeConversationId) {
        this.loadPrivateMessages(
          this.activeConversationId,
          maxSeq(this.privateMessages[this.activeConversationId])
        )
      }
    },

    /** 订阅某条失物信息的消息推送。 */
    subscribeItem(itemId) {
      if (!itemId) return
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        // 连接建立后 syncActiveView 会补发订阅
        return
      }
      socket.send(JSON.stringify({ type: 'item.subscribe', itemId }))
    },

    handleSocketMessage(event) {
      let data
      try {
        data = JSON.parse(event.data)
      } catch (e) {
        return
      }

      switch (data.type) {
        case 'ready':
          this.connected = true
          break
        case 'ack':
          this.applyAck(data)
          break
        case 'message':
          this.handleIncomingMessage(data)
          break
        case 'read':
          this.applyReadReceipt(data)
          break
        case 'error':
          ElMessage.warning(data.message || '聊天操作失败')
          break
        case 'pong':
        default:
          break
      }
    },

    /** 服务端发送确认：用真实 msgId/seq 替换本地乐观消息。 */
    applyAck(data) {
      const message = normalizeMessage(data.message)
      if (!message) return
      if (data.scope === 'private') {
        const conversationId = data.conversationId
        if (!conversationId) return
        if (!this.privateMessages[conversationId]) {
          this.privateMessages[conversationId] = []
        }
        mergeMessage(this.privateMessages[conversationId], message)
        this.updateConversationSummary(conversationId, message)
        return
      }
      const itemId = data.itemId
      if (!itemId) return
      if (!this.itemMessages[itemId]) {
        this.itemMessages[itemId] = []
      }
      mergeMessage(this.itemMessages[itemId], message)
      this.updateThreadSummary(itemId, message)
    },

    handleIncomingMessage(data) {
      const message = normalizeMessage(data.message)
      if (!message) return
      const auth = useAuthStore()
      const mine = String(message.senderId) === String(auth.id)

      if (data.scope === 'item') {
        const itemId = data.itemId || message.itemId
        if (!itemId) return
        if (!this.itemMessages[itemId]) {
          this.itemMessages[itemId] = []
        }
        const added = mergeMessage(this.itemMessages[itemId], message)
        this.updateThreadSummary(itemId, message)
        if (mine) return

        const active = this.visible && this.view === 'item'
          && String(this.activeItem?.id) === String(itemId)
        if (active) {
          this.markRead({ itemId, seq: message.seq })
        } else if (added) {
          this.bumpUnread({ itemId })
        }
        return
      }

      const conversationId = data.conversationId || message.conversationId
      if (!conversationId) return
      if (!this.privateMessages[conversationId]) {
        this.privateMessages[conversationId] = []
      }
      const added = mergeMessage(this.privateMessages[conversationId], message)
      this.updateConversationSummary(conversationId, message)
      if (mine) return

      const active = this.visible && this.view === 'private'
        && String(this.activeConversationId) === String(conversationId)
      if (active) {
        this.markRead({ conversationId, seq: message.seq })
      } else if (added) {
        this.bumpUnread({ conversationId })
      }
    },

    /** 对方已读回执：更新私聊消息的已读状态。 */
    applyReadReceipt(data) {
      const conversationId = data.conversationId
      const seq = Number(data.seq) || 0
      if (!conversationId || !seq) return
      const current = Number(this.peerReadSeq[conversationId] || 0)
      if (seq <= current) return
      this.peerReadSeq[conversationId] = seq
      const conversation = this.conversations.find(
        (item) => String(item.conversationId) === String(conversationId)
      )
      if (conversation) {
        conversation.peerReadSeq = seq
      }
    },

    updateThreadSummary(itemId, message) {
      const thread = this.threads.find((item) => String(item.itemId) === String(itemId))
      if (!thread) {
        this.loadThreads()
        return
      }
      thread.lastContent = message.content
      thread.lastMessageAt = message.createdAt
      thread.lastSeq = message.seq || thread.lastSeq
      this.threads = [thread, ...this.threads.filter((item) => item !== thread)]
    },

    updateConversationSummary(conversationId, message) {
      const conversation = this.conversations.find(
        (item) => String(item.conversationId) === String(conversationId)
      )
      if (!conversation) {
        this.loadConversations()
        return
      }
      conversation.lastContent = message.content
      conversation.lastMessageAt = message.createdAt
      conversation.lastSeq = message.seq || conversation.lastSeq
    },

    bumpUnread({ conversationId = null, itemId = null }) {
      if (conversationId) {
        const conversation = this.conversations.find(
          (item) => String(item.conversationId) === String(conversationId)
        )
        if (conversation) {
          conversation.unread = (conversation.unread || 0) + 1
          this.totalUnread += 1
        } else {
          this.loadConversations()
          this.loadUnread()
        }
        return
      }
      const thread = this.threads.find((item) => String(item.itemId) === String(itemId))
      if (thread) {
        thread.unread = (thread.unread || 0) + 1
        this.totalUnread += 1
      } else {
        this.loadThreads()
        this.loadUnread()
      }
    },

    /** 上报已读水位并清空本地未读。 */
    markRead({ conversationId = null, itemId = null, seq = null } = {}) {
      const key = conversationId ? `p:${conversationId}` : `i:${itemId}`
      const list = conversationId
        ? this.privateMessages[conversationId]
        : this.itemMessages[itemId]
      const target = Number(seq) || maxSeq(list)
      if (!target) return

      const reported = Number(this.readSeq[key] || 0)
      if (target <= reported) {
        this.clearUnread({ conversationId, itemId })
        return
      }
      if (!socket || socket.readyState !== WebSocket.OPEN) return

      this.readSeq[key] = target
      socket.send(JSON.stringify({
        type: 'conv.read',
        ...(conversationId ? { conversationId } : { itemId }),
        seq: target
      }))
      this.clearUnread({ conversationId, itemId })
    },

    clearUnread({ conversationId = null, itemId = null }) {
      if (conversationId) {
        const conversation = this.conversations.find(
          (item) => String(item.conversationId) === String(conversationId)
        )
        if (conversation && conversation.unread) {
          this.totalUnread = Math.max(0, this.totalUnread - conversation.unread)
          conversation.unread = 0
        }
        return
      }
      const thread = this.threads.find((item) => String(item.itemId) === String(itemId))
      if (thread && thread.unread) {
        this.totalUnread = Math.max(0, this.totalUnread - thread.unread)
        thread.unread = 0
      }
    },

    async loadThreads() {
      try {
        const list = await fetchThreadsApi()
        this.threads = list.map((item) => ({
          ...item,
          unread: Number(item.unread || 0),
          lastSeq: Number(item.lastSeq || 0)
        }))
      } catch (e) {
        // 接口异常由 request 拦截器统一提示
      }
    },

    async loadItemMessages(itemId, afterSeq) {
      try {
        const list = await fetchItemMessagesApi(itemId, afterSeq)
        if (!this.itemMessages[itemId]) {
          this.itemMessages[itemId] = []
        }
        list.forEach((row) => mergeMessage(this.itemMessages[itemId], normalizeMessage(row)))
        if (this.visible && this.view === 'item'
          && String(this.activeItem?.id) === String(itemId)) {
          this.markRead({ itemId })
        }
      } catch (e) {
        // 接口异常由 request 拦截器统一提示
      }
    },

    async loadConversations() {
      try {
        const list = await fetchConversationsApi()
        this.conversations = list.map((item) => {
          const peerReadSeq = Number(item.peerReadSeq || 0)
          this.peerReadSeq[item.conversationId] = Math.max(
            Number(this.peerReadSeq[item.conversationId] || 0),
            peerReadSeq
          )
          return {
            ...item,
            unread: Number(item.unread || 0),
            lastSeq: Number(item.lastSeq || 0),
            peerReadSeq
          }
        })
      } catch (e) {
        // 接口异常由 request 拦截器统一提示
      }
    },

    async loadPrivateMessages(conversationId, afterSeq) {
      try {
        const list = await fetchPrivateMessagesApi(conversationId, afterSeq)
        if (!this.privateMessages[conversationId]) {
          this.privateMessages[conversationId] = []
        }
        list.forEach((row) => mergeMessage(this.privateMessages[conversationId], normalizeMessage(row)))
        if (this.visible && this.view === 'private'
          && String(this.activeConversationId) === String(conversationId)) {
          this.markRead({ conversationId })
        }
      } catch (e) {
        // 接口异常由 request 拦截器统一提示
      }
    },

    async loadUnread() {
      try {
        this.totalUnread = await fetchUnreadApi()
      } catch (e) {
        // 接口异常由 request 拦截器统一提示
      }
    },

    selectConversation(conversationId) {
      this.view = 'private'
      this.activeConversationId = conversationId
      this.loadPrivateMessages(conversationId)
    },

    async openPrivateChat(peerUserId, peerName) {
      const auth = useAuthStore()
      if (!peerUserId || String(peerUserId) === String(auth.id)) return
      try {
        const created = await createConversationApi(peerUserId, this.activeItem?.id)
        const exists = this.conversations.find(
          (item) => String(item.conversationId) === String(created.conversationId)
        )
        if (!exists) {
          this.conversations.unshift({
            conversationId: created.conversationId,
            peerUserId: created.peerUserId,
            peerName: created.peerName || peerName,
            lastContent: '',
            lastMessageAt: '',
            lastSeq: Number(created.lastSeq || 0),
            peerReadSeq: 0,
            unread: 0
          })
        }
        this.selectConversation(created.conversationId)
      } catch (e) {
        // 接口异常由 request 拦截器统一提示
      }
    },

    sendMessage(content) {
      const text = (content || '').trim()
      if (!text) return false
      if (!this.connected || !socket || socket.readyState !== WebSocket.OPEN) {
        ElMessage.warning('聊天连接已断开，正在尝试重连')
        this.connect()
        return false
      }
      if (text.length > 500) {
        ElMessage.warning('消息内容不能超过 500 字')
        return false
      }

      const auth = useAuthStore()
      const clientMsgId = createClientMsgId()
      let optimistic
      let frame

      if (this.view === 'private') {
        if (!this.activeConversationId) {
          ElMessage.warning('请先选择一个私聊会话')
          return false
        }
        optimistic = {
          id: null,
          seq: null,
          scope: 'private',
          conversationId: this.activeConversationId,
          senderId: auth.id,
          senderName: auth.name || auth.username || '我',
          content: text,
          status: 1,
          clientMsgId,
          createdAt: nowText(),
          pending: 'sending'
        }
        if (!this.privateMessages[this.activeConversationId]) {
          this.privateMessages[this.activeConversationId] = []
        }
        mergeMessage(this.privateMessages[this.activeConversationId], optimistic)
        frame = {
          type: 'private.send',
          conversationId: this.activeConversationId,
          content: text,
          clientMsgId
        }
      } else if (this.view === 'item' && this.activeItem) {
        optimistic = {
          id: null,
          seq: null,
          scope: 'item',
          itemId: this.activeItem.id,
          senderId: auth.id,
          senderName: auth.name || auth.username || '我',
          content: text,
          status: 1,
          clientMsgId,
          createdAt: nowText(),
          pending: 'sending'
        }
        if (!this.itemMessages[this.activeItem.id]) {
          this.itemMessages[this.activeItem.id] = []
        }
        mergeMessage(this.itemMessages[this.activeItem.id], optimistic)
        frame = {
          type: 'item.send',
          itemId: this.activeItem.id,
          itemTitle: this.activeItem.title,
          content: text,
          clientMsgId
        }
      } else {
        ElMessage.warning('请先选择一条失物信息')
        return false
      }

      try {
        socket.send(JSON.stringify(frame))
      } catch (e) {
        const list = optimistic.scope === 'private'
          ? this.privateMessages[optimistic.conversationId]
          : this.itemMessages[optimistic.itemId]
        const stored = list?.find((item) => item.clientMsgId === clientMsgId)
        if (stored) {
          stored.pending = 'failed'
        }
        ElMessage.warning('发送失败，请重试')
        return false
      }
      return true
    },

    /** 失败消息重试：复用同一 clientMsgId，服务端会做幂等。 */
    retryMessage(message) {
      if (!message || !message.clientMsgId) return
      if (!this.connected || !socket || socket.readyState !== WebSocket.OPEN) {
        ElMessage.warning('聊天连接已断开，正在尝试重连')
        this.connect()
        return
      }
      let frame
      if (message.scope === 'private') {
        frame = {
          type: 'private.send',
          conversationId: message.conversationId,
          content: message.content,
          clientMsgId: message.clientMsgId
        }
      } else {
        const thread = this.threads.find(
          (item) => String(item.itemId) === String(message.itemId)
        )
        frame = {
          type: 'item.send',
          itemId: message.itemId,
          itemTitle: this.activeItem?.title || thread?.itemTitle || '',
          content: message.content,
          clientMsgId: message.clientMsgId
        }
      }
      message.pending = 'sending'
      try {
        socket.send(JSON.stringify(frame))
      } catch (e) {
        message.pending = 'failed'
      }
    },

    markPendingFailed() {
      const lists = [
        ...Object.values(this.itemMessages),
        ...Object.values(this.privateMessages)
      ]
      lists.forEach((list) => {
        list.forEach((message) => {
          if (message.pending === 'sending') {
            message.pending = 'failed'
          }
        })
      })
    }
  }
})

function normalizeMessage(message) {
  if (!message) return null
  return {
    ...message,
    id: message.id ?? message.msgId,
    seq: message.seq == null ? null : Number(message.seq)
  }
}

/** 合并消息：按 msgId 或 clientMsgId 去重；返回是否新增。 */
function mergeMessage(list, message) {
  if (!message || !list) return false
  const byId = message.id
    ? list.findIndex((item) => item.id && String(item.id) === String(message.id))
    : -1
  if (byId >= 0) {
    list[byId] = { ...list[byId], ...message, pending: '' }
    sortMessages(list)
    return false
  }
  const byClient = message.clientMsgId
    ? list.findIndex((item) => item.clientMsgId && item.clientMsgId === message.clientMsgId)
    : -1
  if (byClient >= 0) {
    list[byClient] = { ...message, pending: '' }
    sortMessages(list)
    return false
  }
  list.push(message)
  sortMessages(list)
  return true
}

/** 有 seq 的按 seq 正序，乐观消息（无 seq）排在最后。 */
function sortMessages(list) {
  list.sort((a, b) => {
    const seqA = Number(a.seq) || 0
    const seqB = Number(b.seq) || 0
    if (seqA && seqB) return seqA - seqB
    if (seqA) return -1
    if (seqB) return 1
    return 0
  })
}

function maxSeq(list) {
  if (!Array.isArray(list)) return 0
  return list.reduce((max, item) => Math.max(max, Number(item.seq) || 0), 0)
}

function createClientMsgId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return `c-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function nowText() {
  const date = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function startHeartbeat() {
  stopHeartbeat()
  lastSocketMessageAt = Date.now()
  heartbeatTimer = setInterval(() => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return
    if (Date.now() - lastSocketMessageAt > HEARTBEAT_TIMEOUT) {
      // 长时间收不到任何帧，主动断开触发重连
      try {
        socket.close()
      } catch (e) {
        // 忽略关闭异常
      }
      return
    }
    socket.send(JSON.stringify({ type: 'ping' }))
  }, HEARTBEAT_INTERVAL)
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
}

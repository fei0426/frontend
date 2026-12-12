<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { ElMessageBox } from 'element-plus/es/components/message-box/index'
import {
  ChatDotRound,
  Delete,
  Document,
  Plus,
  Promotion,
  User
} from '@element-plus/icons-vue'

import {
  chatQa,
  deleteQaSession,
  listQaMessages,
  listQaSessions,
  submitQaFeedback
} from '../api/qa'

const sessions = ref([])
const activeSessionNo = ref('')
const messages = ref([greeting()])
const userInput = ref('')
const loading = ref(false)
const historyLoading = ref(false)
const feedbackLoading = ref('')
const citationVisible = ref(false)
const activeCitation = ref(null)
const chatBodyRef = ref(null)

const suggestions = [
  '宿舍报修多久能处理？',
  '在读证明需要准备哪些材料？',
  '图书馆借阅逾期怎么处理？'
]

const activeSession = computed(() =>
  sessions.value.find((item) => item.sessionNo === activeSessionNo.value)
)

function greeting() {
  return {
    role: 'assistant',
    text: '你好，我是校园通助手。我会依据校园知识库回答办事流程和校园服务问题，并展示引用来源。',
    citations: [],
    messageId: null,
    feedbackScore: null
  }
}

onMounted(loadSessions)

async function loadSessions() {
  historyLoading.value = true
  try {
    sessions.value = await listQaSessions()
  } catch (error) {
    sessions.value = []
  } finally {
    historyLoading.value = false
  }
}

async function openSession(sessionNo) {
  if (loading.value || sessionNo === activeSessionNo.value) return
  historyLoading.value = true
  try {
    const rows = await listQaMessages(sessionNo)
    activeSessionNo.value = sessionNo
    messages.value = [greeting()]
    for (const row of rows) {
      messages.value.push({
        role: 'user',
        text: row.question,
        citations: []
      })
      messages.value.push({
        role: 'assistant',
        text: row.answer,
        citations: row.citations || [],
        messageId: row.messageId,
        feedbackScore: row.feedbackScore
      })
    }
    await scrollToBottom()
  } catch (error) {
    ElMessage.error(error.message || '加载会话失败')
  } finally {
    historyLoading.value = false
  }
}

function newSession() {
  if (loading.value) return
  activeSessionNo.value = ''
  messages.value = [greeting()]
  userInput.value = ''
}

async function removeSession(session) {
  try {
    await ElMessageBox.confirm(`确定删除会话“${session.title}”吗？`, '删除会话', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  try {
    await deleteQaSession(session.sessionNo)
    sessions.value = sessions.value.filter((row) => row.sessionNo !== session.sessionNo)
    if (session.sessionNo === activeSessionNo.value) newSession()
    ElMessage.success('会话已删除')
  } catch (error) {
    ElMessage.error(error.message || '删除会话失败')
  }
}

async function sendMessage(prefill) {
  const text = (prefill || userInput.value).trim()
  if (!text || loading.value) return

  messages.value.push({ role: 'user', text, citations: [] })
  userInput.value = ''
  loading.value = true
  await scrollToBottom()
  try {
    const data = await chatQa({
      query: text,
      sessionId: activeSessionNo.value || undefined,
      topK: 5
    })
    activeSessionNo.value = data.sessionNo || activeSessionNo.value
    messages.value.push({
      role: 'assistant',
      text: data.answer || '暂时没有找到答案。',
      citations: data.citations || [],
      messageId: data.messageId,
      feedbackScore: null
    })
    await loadSessions()
  } catch (error) {
    messages.value.push({
      role: 'assistant',
      text: error.message || '问答服务暂时不可用，请稍后重试。',
      citations: []
    })
  } finally {
    loading.value = false
    await scrollToBottom()
  }
}

async function feedback(message, score) {
  if (!message.messageId || feedbackLoading.value) return
  let content = ''
  if (score === -1) {
    try {
      const result = await ElMessageBox.prompt(
        '可以补充哪个地方不准确或有遗漏吗？',
        '反馈问题',
        {
          confirmButtonText: '提交',
          cancelButtonText: '跳过',
          inputType: 'textarea',
          inputPlaceholder: '选填，最多 1000 个字符'
        }
      )
      content = result.value || ''
    } catch {
      content = ''
    }
  }

  feedbackLoading.value = message.messageId
  try {
    await submitQaFeedback(message.messageId, {
      score,
      feedbackType: score === -1 ? 1 : null,
      content
    })
    message.feedbackScore = score
    ElMessage.success(score === 1 ? '感谢反馈' : '反馈已提交')
  } catch (error) {
    ElMessage.error(error.message || '反馈提交失败')
  } finally {
    feedbackLoading.value = ''
  }
}

function showCitation(citation) {
  activeCitation.value = citation
  citationVisible.value = true
}

function citationTitle(citation) {
  return citation.title || citation.docTitle || citation.source || '知识库引用'
}

async function scrollToBottom() {
  await nextTick()
  if (chatBodyRef.value) {
    chatBodyRef.value.scrollTop = chatBodyRef.value.scrollHeight
  }
}

function handleKeydown(event) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    sendMessage()
  }
}

function formatTime(value) {
  if (!value) return ''
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
}
</script>

<template>
  <section class="qa-workbench">
    <aside class="qa-sidebar">
      <el-button type="primary" :icon="Plus" class="new-chat-button" @click="newSession">
        新建对话
      </el-button>
      <div class="history-head">
        <span>历史会话</span>
        <span>{{ sessions.length }}</span>
      </div>
      <div v-loading="historyLoading" class="history-list">
        <button
          v-for="session in sessions"
          :key="session.sessionNo"
          type="button"
          class="history-item"
          :class="{ active: session.sessionNo === activeSessionNo }"
          @click="openSession(session.sessionNo)"
        >
          <span class="history-copy">
            <strong>{{ session.title || '未命名会话' }}</strong>
            <small>{{ formatTime(session.lastMessageAt) }} · {{ session.messageCount || 0 }} 条</small>
          </span>
          <el-icon
            class="history-delete"
            title="删除会话"
            @click.stop="removeSession(session)"
          >
            <Delete />
          </el-icon>
        </button>
        <el-empty
          v-if="!historyLoading && !sessions.length"
          description="暂无历史会话"
          :image-size="64"
        />
      </div>
    </aside>

    <div class="qa-main">
      <header class="chat-head">
        <div class="chat-head-main">
          <span class="assistant-mark"><el-icon><ChatDotRound /></el-icon></span>
          <div>
            <h1>{{ activeSession?.title || '校园通智能问答' }}</h1>
            <p>基于已发布校园知识回答，并展示引用来源</p>
          </div>
        </div>
        <span class="assistant-state"><i />服务在线</span>
      </header>

      <div ref="chatBodyRef" class="chat-body">
        <div
          v-for="(message, index) in messages"
          :key="`${message.messageId || 'local'}-${index}`"
          class="chat-message"
          :class="message.role === 'user' ? 'msg-user' : 'msg-assistant'"
        >
          <span class="msg-avatar">
            <el-icon>
              <User v-if="message.role === 'user'" />
              <ChatDotRound v-else />
            </el-icon>
          </span>
          <div class="msg-content">
            <span class="msg-role">{{ message.role === 'user' ? '我' : '校园通助手' }}</span>
            <div class="msg-bubble">
              <p>{{ message.text }}</p>
              <div v-if="message.citations?.length" class="citations">
                <span class="citation-label">参考来源</span>
                <button
                  v-for="(citation, citationIndex) in message.citations"
                  :key="citation.chunkId || citationIndex"
                  type="button"
                  class="citation-button"
                  @click="showCitation(citation)"
                >
                  <el-icon><Document /></el-icon>
                  {{ citationTitle(citation) }}
                </button>
              </div>
              <div v-if="message.messageId && message.role === 'assistant'" class="feedback-row">
                <span>这个回答有帮助吗？</span>
                <button
                  type="button"
                  :class="{ active: message.feedbackScore === 1 }"
                  :disabled="feedbackLoading === message.messageId"
                  @click="feedback(message, 1)"
                >
                  有帮助
                </button>
                <button
                  type="button"
                  :class="{ active: message.feedbackScore === -1 }"
                  :disabled="feedbackLoading === message.messageId"
                  @click="feedback(message, -1)"
                >
                  没帮助
                </button>
              </div>
            </div>
          </div>
        </div>

        <div v-if="loading" class="chat-message msg-assistant">
          <span class="msg-avatar"><el-icon><ChatDotRound /></el-icon></span>
          <div class="msg-content">
            <span class="msg-role">校园通助手</span>
            <div class="msg-bubble msg-loading"><span /><span /><span /></div>
          </div>
        </div>
      </div>

      <footer class="chat-composer">
        <div v-if="messages.length <= 2" class="suggestion-row">
          <span>可以这样问</span>
          <button
            v-for="suggestion in suggestions"
            :key="suggestion"
            type="button"
            @click="sendMessage(suggestion)"
          >
            {{ suggestion }}
          </button>
        </div>
        <div class="composer-box">
          <textarea
            v-model="userInput"
            rows="2"
            placeholder="输入校园服务问题，按 Enter 发送，Shift + Enter 换行"
            @keydown="handleKeydown"
          />
          <div class="composer-foot">
            <span>回答依据校园知识库，仅供参考</span>
            <el-button
              type="primary"
              :icon="Promotion"
              :disabled="loading || !userInput.trim()"
              @click="sendMessage()"
            >
              {{ loading ? '思考中' : '发送' }}
            </el-button>
          </div>
        </div>
      </footer>
    </div>

    <el-drawer v-model="citationVisible" title="引用详情" size="460px">
      <template v-if="activeCitation">
        <h3 class="citation-title">{{ citationTitle(activeCitation) }}</h3>
        <p class="citation-meta">
          版本 {{ activeCitation.docVersion || '-' }}
          · 相关度 {{ Math.round(Number(activeCitation.score || 0) * 100) }}%
        </p>
        <p class="citation-snippet">{{ activeCitation.snippet || '暂无引用片段' }}</p>
      </template>
    </el-drawer>
  </section>
</template>

<style scoped>
.qa-workbench {
  display: grid;
  min-height: calc(100vh - 154px);
  grid-template-columns: 250px minmax(0, 1fr);
  overflow: hidden;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-panel);
  background: var(--sp-surface);
}

.qa-sidebar {
  display: flex;
  min-width: 0;
  flex-direction: column;
  padding: 16px 12px;
  border-right: 1px solid var(--sp-border);
  background: var(--sp-surface-soft);
}

.new-chat-button {
  width: 100%;
}

.history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 20px 6px 8px;
  color: var(--sp-muted);
  font-size: 11px;
  font-weight: 650;
}

.history-list {
  display: grid;
  min-height: 120px;
  gap: 6px;
  overflow-y: auto;
}

.history-item {
  display: flex;
  align-items: center;
  width: 100%;
  gap: 8px;
  padding: 10px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--sp-text);
  text-align: left;
  cursor: pointer;
}

.history-item:hover,
.history-item.active {
  border-color: var(--sp-border);
  background: var(--sp-surface);
}

.history-copy {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 3px;
}

.history-copy strong,
.history-copy small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-copy strong {
  font-size: 12px;
}

.history-copy small {
  color: var(--sp-faint);
  font-size: 10px;
}

.history-delete {
  color: var(--sp-faint);
}

.history-delete:hover {
  color: var(--sp-danger);
}

.qa-main {
  display: flex;
  min-width: 0;
  flex-direction: column;
}

.chat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 18px 22px;
  border-bottom: 1px solid var(--sp-border);
}

.chat-head-main {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 12px;
}

.assistant-mark {
  display: grid;
  width: 40px;
  height: 40px;
  flex: 0 0 40px;
  place-items: center;
  border-radius: 10px;
  background: var(--sp-sage);
  color: var(--sp-primary-strong);
}

.chat-head h1 {
  overflow: hidden;
  margin: 0;
  color: var(--sp-ink);
  font-size: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-head p {
  margin: 4px 0 0;
  color: var(--sp-muted);
  font-size: 11px;
}

.assistant-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--sp-muted);
  font-size: 11px;
  white-space: nowrap;
}

.assistant-state i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--sp-primary);
}

.chat-body {
  display: flex;
  min-height: 380px;
  max-height: calc(100vh - 380px);
  flex: 1;
  flex-direction: column;
  gap: 22px;
  overflow-y: auto;
  padding: 24px;
  background: #fbfcfa;
}

.chat-message {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.msg-user {
  flex-direction: row-reverse;
}

.msg-avatar {
  display: grid;
  width: 32px;
  height: 32px;
  flex: 0 0 32px;
  place-items: center;
  border-radius: 9px;
  background: var(--sp-sage);
  color: var(--sp-primary-strong);
}

.msg-user .msg-avatar {
  background: var(--sp-surface-tint);
}

.msg-content {
  display: grid;
  max-width: min(80%, 780px);
  gap: 5px;
}

.msg-user .msg-content {
  justify-items: end;
}

.msg-role {
  color: var(--sp-muted);
  font-size: 10px;
  font-weight: 600;
}

.msg-bubble {
  padding: 13px 16px;
  border: 1px solid var(--sp-border);
  border-radius: 4px 12px 12px;
  background: var(--sp-surface);
  color: var(--sp-text);
  font-size: 14px;
  line-height: 1.75;
}

.msg-user .msg-bubble {
  border-color: var(--sp-primary);
  border-radius: 12px 4px 12px 12px;
  background: var(--sp-primary);
  color: #fff;
}

.msg-bubble p {
  margin: 0;
  white-space: pre-wrap;
}

.citations {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  margin-top: 11px;
  padding-top: 9px;
  border-top: 1px solid var(--sp-border);
}

.citation-label {
  color: var(--sp-muted);
  font-size: 10px;
  font-weight: 650;
}

.citation-button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border: 1px solid var(--sp-border);
  border-radius: 6px;
  background: var(--sp-surface-soft);
  color: var(--sp-primary-strong);
  font-size: 11px;
  cursor: pointer;
}

.feedback-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  color: var(--sp-faint);
  font-size: 10px;
}

.feedback-row button {
  padding: 3px 7px;
  border: 1px solid var(--sp-border);
  border-radius: 5px;
  background: transparent;
  color: var(--sp-muted);
  font-size: 10px;
  cursor: pointer;
}

.feedback-row button.active {
  border-color: var(--sp-primary);
  color: var(--sp-primary-strong);
  background: var(--sp-sage);
}

.msg-loading {
  display: flex;
  gap: 5px;
  min-height: 42px;
}

.msg-loading span {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--sp-primary);
  animation: chat-bounce 1.2s infinite ease-in-out;
}

.msg-loading span:nth-child(2) { animation-delay: 0.15s; }
.msg-loading span:nth-child(3) { animation-delay: 0.3s; }

@keyframes chat-bounce {
  0%, 80%, 100% { transform: scale(0.55); opacity: 0.35; }
  40% { transform: scale(1); opacity: 1; }
}

.chat-composer {
  padding: 14px 18px 18px;
  border-top: 1px solid var(--sp-border);
}

.suggestion-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.suggestion-row span {
  color: var(--sp-muted);
  font-size: 10px;
}

.suggestion-row button {
  padding: 6px 10px;
  border: 1px solid var(--sp-border);
  border-radius: 999px;
  background: var(--sp-surface-soft);
  color: var(--sp-text);
  font-size: 11px;
  cursor: pointer;
}

.composer-box {
  padding: 10px 12px 9px;
  border: 1px solid var(--sp-border-strong);
  border-radius: 10px;
}

.composer-box:focus-within {
  border-color: var(--sp-primary);
}

.composer-box textarea {
  width: 100%;
  min-height: 48px;
  padding: 2px;
  border: 0;
  background: transparent;
  color: var(--sp-text);
  font: inherit;
  font-size: 13px;
  line-height: 1.6;
  outline: none;
  resize: none;
}

.composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 8px;
  border-top: 1px solid #edf1ee;
}

.composer-foot span {
  color: var(--sp-faint);
  font-size: 10px;
}

.citation-title {
  margin: 0 0 8px;
  color: var(--sp-ink);
  font-size: 18px;
}

.citation-meta {
  color: var(--sp-muted);
  font-size: 12px;
}

.citation-snippet {
  margin-top: 18px;
  color: var(--sp-text);
  font-size: 14px;
  line-height: 1.8;
  white-space: pre-wrap;
}

@media (max-width: 900px) {
  .qa-workbench {
    grid-template-columns: 1fr;
  }

  .qa-sidebar {
    max-height: 220px;
    border-right: 0;
    border-bottom: 1px solid var(--sp-border);
  }

  .chat-body {
    max-height: none;
  }

  .msg-content {
    max-width: calc(100% - 42px);
  }
}
</style>

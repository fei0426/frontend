<script setup>
import { computed } from 'vue'

/**
 * 消息中心里的单条「失物匹配」消息。
 * 结构：类型图标 → 标题 → 摘要（源物品/候选地点/相对时间）→ 动作。
 */
const props = defineProps({
  notification: { type: Object, required: true }
})

const emit = defineEmits(['read', 'open'])

const payload = computed(() => props.notification.payload || {})

const relativeTime = computed(() => {
  const raw = props.notification.createTime
  if (!raw) return ''
  const time = new Date(raw).getTime()
  if (Number.isNaN(time)) return ''
  const diff = Date.now() - time
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前`
  return `${Math.floor(diff / 86400000)} 天前`
})

const summary = computed(() => {
  const parts = []
  if (payload.value.candidateTitle) parts.push(payload.value.candidateTitle)
  if (payload.value.candidatePlace) parts.push(payload.value.candidatePlace)
  if (relativeTime.value) parts.push(relativeTime.value)
  return parts.join(' · ')
})

function open() {
  emit('read', props.notification)
  emit('open', props.notification)
}
</script>

<template>
  <li
    class="match-msg"
    :class="{ 'is-unread': !notification.read }"
    tabindex="0"
    role="button"
    @click="open"
    @keydown.enter="open"
  >
    <span class="match-msg-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7">
        <circle cx="11" cy="11" r="6.2" />
        <path d="M15.6 15.6 21 21" stroke-linecap="round" />
        <path d="M8.6 11.2h4.8M11 8.8v4.8" stroke-linecap="round" opacity="0.55" />
      </svg>
    </span>

    <div class="match-msg-body">
      <div class="match-msg-title">
        <span v-if="!notification.read" class="match-msg-dot" />
        {{ notification.title || '发现相似失物，请确认' }}
      </div>
      <p class="match-msg-summary">{{ summary || notification.content }}</p>
      <span class="match-msg-action">查看相似物品</span>
    </div>
  </li>
</template>

<style scoped>
.match-msg {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 6px;
  border-bottom: 1px solid #edf1ee;
  cursor: pointer;
}

.match-msg:hover,
.match-msg:focus-visible {
  background: var(--sp-surface-soft);
  outline: none;
}

.match-msg-icon {
  display: grid;
  width: 26px;
  height: 26px;
  flex: 0 0 26px;
  place-items: center;
  border-radius: 7px;
  background: #eef3f0;
  color: #3d6b5c;
}

.match-msg-body {
  min-width: 0;
  flex: 1;
}

.match-msg-title {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--sp-text);
  font-size: 13px;
  line-height: 1.5;
}

.match-msg.is-unread .match-msg-title {
  color: var(--sp-ink);
  font-weight: 620;
}

.match-msg-dot {
  width: 6px;
  height: 6px;
  flex: 0 0 6px;
  border-radius: 50%;
  background: var(--sp-primary);
}

.match-msg-summary {
  margin: 4px 0 0;
  overflow: hidden;
  color: var(--sp-muted);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.match-msg-action {
  display: inline-block;
  margin-top: 5px;
  color: var(--sp-primary);
  font-size: 11px;
  font-weight: 600;
}
</style>

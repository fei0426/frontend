<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus/es/components/message/index'
import { notices, markAllRead as markAllNoticesRead } from '../mock/notices'
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../api/lostMatch'
import NotificationMatchItem from '../components/lostmatch/NotificationMatchItem.vue'

/**
 * 消息全部页：校园公告 + 失物匹配两个 Tab。
 * 从右上角「查看全部通知」进来，tab 由 ?tab=notice|match 决定。
 */
const route = useRoute()
const router = useRouter()

const tab = ref(route.query.tab === 'match' ? 'match' : 'notice')
const matchList = ref([])
const page = ref(1)
const size = 20
const total = ref(0)
const loading = ref(false)
const failed = ref(false)

const pages = computed(() => Math.max(1, Math.ceil(total.value / size)))
const noticeUnread = computed(() => notices.filter((row) => row.unread).length)
const matchUnread = computed(() => matchList.value.filter((row) => !row.read).length)

function switchTab(next) {
  tab.value = next
  router.replace({ path: '/notifications', query: { tab: next } })
  // 切到「失物匹配」时才真正拉数据，避免首屏多打一次请求
  if (next === 'match') loadMatch()
}

async function loadMatch() {
  loading.value = true
  failed.value = false
  try {
    const data = await listUserNotifications({ page: page.value, size })
    matchList.value = data.list || []
    total.value = data.total || 0
  } catch (error) {
    failed.value = true
    matchList.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

async function openMatch(notification) {
  const payload = notification.payload || {}
  const wasUnread = !notification.read
  if (wasUnread) notification.read = true
  if (payload.matchId && payload.sourceItemId) {
    router.push({
      path: `/lostfound/${payload.candidateItemId || payload.sourceItemId}`,
      query: { matchId: payload.matchId, sourceItemId: payload.sourceItemId }
    })
  }
  if (wasUnread) {
    try {
      await markNotificationRead(notification.id)
    } catch (error) {
      notification.read = false
    }
  }
}

async function markAll() {
  markAllNoticesRead()
  matchList.value.forEach((row) => {
    row.read = true
  })
  try {
    await markAllNotificationsRead()
    ElMessage.success('已全部标记为已读')
  } catch (error) {
    ElMessage.warning('线上消息已标记，服务暂不可用')
    loadMatch()
  }
}

onMounted(() => {
  if (tab.value === 'match') loadMatch()
})
</script>

<template>
  <div class="notice-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">消息中心</h1>
        <p class="page-desc">校园公告与失物匹配提醒集中在这里，右上角角标为两者未读之和。</p>
      </div>
      <el-button plain @click="markAll">全部已读</el-button>
    </header>

    <div class="notice-page-tabs">
      <button
        type="button"
        class="notice-page-tab"
        :class="{ active: tab === 'notice' }"
        @click="switchTab('notice')"
      >
        校园公告
        <span v-if="noticeUnread" class="tab-badge">{{ noticeUnread }}</span>
      </button>
      <button
        type="button"
        class="notice-page-tab"
        :class="{ active: tab === 'match' }"
        @click="switchTab('match')"
      >
        失物匹配
        <span v-if="matchUnread" class="tab-badge">{{ matchUnread }}</span>
      </button>
    </div>

    <!-- 校园公告：沿用现有 mock 数据 -->
    <section v-if="tab === 'notice'" class="panel notice-panel">
      <ul class="notice-full-list">
        <li
          v-for="item in notices"
          :key="item.id"
          class="notice-full-item"
          :class="{ 'is-unread': item.unread }"
          @click="item.unread = false"
        >
          <span v-if="item.unread" class="notice-full-dot" />
          <div>
            <strong>{{ item.title }}</strong>
            <p>{{ item.publisher }} · {{ item.publishAt }}</p>
          </div>
          <span class="notice-full-type">{{ item.type }}</span>
        </li>
      </ul>
    </section>

    <!-- 失物匹配：真实站内通知 -->
    <section v-else class="panel notice-panel">
      <ul v-if="matchList.length" class="notice-full-list">
        <NotificationMatchItem
          v-for="row in matchList"
          :key="row.id"
          :notification="row"
          @read="() => {}"
          @open="openMatch"
        />
      </ul>

      <div v-else-if="loading" class="notice-empty-state">正在加载…</div>
      <div v-else-if="failed" class="notice-empty-state">
        消息服务暂时不可用，稍后再试；不影响物品浏览与发布。
        <el-button size="small" plain @click="loadMatch">重试</el-button>
      </div>
      <div v-else class="notice-empty-state">暂无失物匹配提醒</div>

      <el-pagination
        v-if="total > size"
        v-model:current-page="page"
        :page-size="size"
        :total="total"
        layout="prev, pager, next"
        class="notice-pagination"
        @current-change="loadMatch"
      />
    </section>
  </div>
</template>

<style scoped>
.notice-page {
  max-width: 1000px;
  margin: 0 auto;
}

.notice-page-tabs {
  display: flex;
  gap: 8px;
  margin: 16px 0 12px;
}

.notice-page-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 14px;
  border: 1px solid var(--sp-border);
  border-radius: 999px;
  background: var(--sp-surface);
  color: var(--sp-muted);
  font-size: 13px;
  cursor: pointer;
}

.notice-page-tab.active {
  border-color: var(--sp-primary);
  background: var(--sp-surface-tint);
  color: var(--sp-primary-strong);
  font-weight: 620;
}

.tab-badge {
  min-width: 17px;
  padding: 0 4px;
  border-radius: 999px;
  background: #d9963f;
  color: #fff;
  font-size: 10px;
  line-height: 17px;
  text-align: center;
}

.notice-panel {
  padding: 10px 24px 18px;
}

.notice-full-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.notice-full-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 16px 0;
  border-bottom: 1px solid #edf1ee;
  cursor: pointer;
}

.notice-full-item.is-unread strong {
  color: var(--sp-ink);
  font-weight: 650;
}

.notice-full-item strong {
  color: var(--sp-text);
  font-size: 14px;
  font-weight: 560;
}

.notice-full-item p {
  margin: 5px 0 0;
  color: var(--sp-muted);
  font-size: 12px;
}

.notice-full-dot {
  width: 6px;
  height: 6px;
  margin-top: 7px;
  flex: 0 0 6px;
  border-radius: 50%;
  background: #d9963f;
}

.notice-full-type {
  margin-left: auto;
  color: var(--sp-faint);
  font-size: 11px;
}

.notice-empty-state {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 48px 12px;
  color: var(--sp-muted);
  font-size: 13px;
  text-align: center;
}

.notice-pagination {
  justify-content: flex-end;
  margin-top: 14px;
}
</style>

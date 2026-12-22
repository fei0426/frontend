<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus/es/components/message/index'
import { ElMessageBox } from 'element-plus/es/components/message-box/index'
import {
  ArrowDown,
  Bell,
  Calendar,
  ChatDotRound,
  Checked,
  Connection,
  CreditCard,
  DataAnalysis,
  Download,
  Grid,
  HomeFilled,
  Key,
  Lock,
  Menu,
  Reading,
  School,
  Search,
  Setting,
  SwitchButton,
  Tickets,
  TrendCharts,
  UploadFilled,
  User,
  UserFilled
} from '@element-plus/icons-vue'
import 'element-plus/es/components/message/style/css'
import 'element-plus/es/components/message-box/style/css'

// 菜单里的 icon 存字符串名，这里映射成真正的组件；
// 这样 router/menu.js 不必静态引入图标库，登录页无需为侧边栏图标加载 40KB。
const MENU_ICONS = {
  'home-filled': HomeFilled,
  'chat-dot-round': ChatDotRound,
  'credit-card': CreditCard,
  reading: Reading,
  calendar: Calendar,
  grid: Grid,
  tickets: Tickets,
  checked: Checked,
  'upload-filled': UploadFilled,
  download: Download,
  search: Search,
  user: User,
  'data-analysis': DataAnalysis,
  'trend-charts': TrendCharts,
  connection: Connection,
  key: Key,
  lock: Lock,
  bell: Bell,
  school: School,
  setting: Setting
}

function iconOf(name) {
  return MENU_ICONS[name] || Grid
}

import { useAuthStore } from '../stores/auth'
import { menuTree } from '../router/menu'
import { notices, markAllRead } from '../mock/notices'
import {
  getUnreadNotificationCount,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../api/lostMatch'
import NotificationMatchItem from '../components/lostmatch/NotificationMatchItem.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

// 失物匹配消息：真实的站内通知（AI 匹配异步产生）
const matchNotifications = ref([])
const matchUnread = ref(0)
const matchLoading = ref(false)
const noticeTab = ref('notice')

const noticeUnread = computed(() => notices.filter((item) => item.unread).length)
// 角标 = 校园公告未读 + 失物匹配未读，超过 99 显示 99+
const unreadCount = computed(() => noticeUnread.value + matchUnread.value)
const pageTitle = computed(() => route.meta?.title || '工作台')
const authInitial = computed(() => (auth.name || '校园用户').trim().slice(0, 1))
const roleLabel = computed(() => auth.roles?.join(' / ') || '校园用户')
const canAddAccount = computed(() => auth.accounts.length < 3)

const noticeVisible = ref(false)
const mobileMenuOpen = ref(false)
const isMobile = ref(false)
const accountDialogVisible = ref(false)
const switchingAccountId = ref('')
let mediaQuery

function syncViewport(event) {
  isMobile.value = event.matches
  if (!event.matches) mobileMenuOpen.value = false
}

onMounted(() => {
  mediaQuery = window.matchMedia('(max-width: 900px)')
  syncViewport(mediaQuery)
  mediaQuery.addEventListener('change', syncViewport)
  loadMatchNotifications()
  loadMatchUnread()
})

// 打开弹层时刷新一次，避免长时间挂着页面看不到新消息
watch(noticeVisible, (visible) => {
  if (visible) {
    loadMatchNotifications()
    loadMatchUnread()
  }
})

async function loadMatchNotifications() {
  matchLoading.value = true
  try {
    const data = await listUserNotifications({ page: 1, size: 20 })
    matchNotifications.value = data.list || []
  } catch (error) {
    // 匹配服务/通知接口不可用时静默降级，校园公告照常可用
    matchNotifications.value = []
  } finally {
    matchLoading.value = false
  }
}

async function loadMatchUnread() {
  try {
    matchUnread.value = await getUnreadNotificationCount()
  } catch (error) {
    matchUnread.value = 0
  }
}

async function openMatchNotification(notification) {
  // 先本地减一，接口失败再回滚；标记已读失败仍然允许跳转
  const wasUnread = !notification.read
  if (wasUnread) {
    notification.read = true
    matchUnread.value = Math.max(0, matchUnread.value - 1)
  }
  noticeVisible.value = false
  const payload = notification.payload || {}
  if (payload.matchId && payload.sourceItemId) {
    router.push({
      path: `/lostfound/${payload.candidateItemId || payload.sourceItemId}`,
      query: {
        matchId: payload.matchId,
        sourceItemId: payload.sourceItemId
      }
    })
  } else {
    router.push('/notifications?tab=match')
  }
  if (wasUnread) {
    try {
      await markNotificationRead(notification.id)
    } catch (error) {
      notification.read = false
      matchUnread.value += 1
    }
  }
}

onBeforeUnmount(() => {
  mediaQuery?.removeEventListener('change', syncViewport)
})

function openNotice(item) {
  item.unread = false
}

async function handleMarkAllRead() {
  markAllRead()
  matchNotifications.value.forEach((row) => {
    row.read = true
  })
  matchUnread.value = 0
  ElMessage.success('已全部标记为已读')
  try {
    await markAllNotificationsRead()
  } catch (error) {
    loadMatchUnread()
  }
}

function goAllNotices() {
  noticeVisible.value = false
  router.push(noticeTab.value === 'match' ? '/notifications?tab=match' : '/notices')
}

const visibleMenus = computed(() =>
  menuTree
    .map((node) => {
      if (!node.children) {
        return auth.hasPermission(node.meta?.permission) ? node : null
      }
      const children = node.children.filter((child) =>
        auth.hasPermission(child.meta?.permission)
      )
      return children.length ? { ...node, children } : null
    })
    .filter(Boolean)
)

async function handleLogout() {
  try {
    await ElMessageBox.confirm('确定要退出登录吗？', '退出登录', {
      type: 'warning',
      confirmButtonText: '退出',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  auth.logout()
  router.push('/login')
}

function handleUserCommand(command) {
  if (command === 'profile') {
    router.push('/profile')
    return
  }
  if (command === 'switch') {
    accountDialogVisible.value = true
    return
  }
  if (command === 'logout') {
    handleLogout()
  }
}

async function switchToAccount(account) {
  if (String(account.id) === String(auth.id)) return
  switchingAccountId.value = account.id
  try {
    await auth.switchAccount(account.id)
    accountDialogVisible.value = false
    ElMessage.success(`已切换为 ${auth.name}`)
    await router.replace('/home')
    window.location.reload()
  } catch (error) {
    ElMessage.error(error.message || '账号切换失败')
  } finally {
    switchingAccountId.value = ''
  }
}

async function loginAnotherAccount() {
  if (!canAddAccount.value) {
    ElMessage.warning('最多保存 3 个账号')
    return
  }
  accountDialogVisible.value = false
  auth.logout()
  await router.replace('/login')
}

function accountInitial(account) {
  return (account.name || account.username || '?').trim().slice(0, 1)
}

function accountRole(account) {
  return account.roles?.join(' / ') || '校园用户'
}
</script>

<template>
  <el-container class="layout">
    <div v-if="isMobile && mobileMenuOpen" class="mobile-overlay" @click="mobileMenuOpen = false" />

    <el-aside
      width="244px"
      class="layout-aside"
      :class="{ 'is-mobile-open': mobileMenuOpen }"
    >
      <div class="layout-brand">
        <span class="layout-logo"><el-icon><School /></el-icon></span>
        <span class="layout-brand-copy">
          <strong>校园通</strong>
          <small>StudyPal Service Desk</small>
        </span>
      </div>

      <el-scrollbar class="layout-scroll">
        <el-menu
          :default-active="route.path"
          router
          class="layout-menu"
          @select="mobileMenuOpen = false"
        >
          <template v-for="node in visibleMenus" :key="node.key || node.path">
            <el-sub-menu v-if="node.children" :index="node.key">
              <template #title>
                <el-icon><component :is="iconOf(node.icon)" /></el-icon>
                <span>{{ node.title }}</span>
              </template>
              <el-menu-item
                v-for="child in node.children"
                :key="child.path"
                :index="child.path"
              >
                <el-icon><component :is="iconOf(child.meta.icon)" /></el-icon>
                <span>{{ child.meta.title }}</span>
              </el-menu-item>
            </el-sub-menu>

            <el-menu-item v-else :index="node.path">
              <el-icon><component :is="iconOf(node.meta.icon)" /></el-icon>
              <span>{{ node.meta.title }}</span>
            </el-menu-item>
          </template>
        </el-menu>
      </el-scrollbar>

      <div class="layout-aside-foot">
        <span class="layout-status-dot" />
        <span>校园服务运行中</span>
      </div>
    </el-aside>

    <el-container class="layout-content">
      <el-header class="layout-header">
        <div class="header-left">
          <el-button
            v-if="isMobile"
            class="mobile-menu-button"
            :icon="Menu"
            text
            circle
            @click="mobileMenuOpen = !mobileMenuOpen"
          />
          <div class="layout-breadcrumb">
            <span>校园通</span>
            <i>/</i>
            <strong>{{ pageTitle }}</strong>
          </div>
        </div>

        <div class="layout-header-right">
          <el-popover
            v-model:visible="noticeVisible"
            placement="bottom-end"
            :width="380"
            trigger="click"
            popper-class="notice-popover"
          >
            <template #reference>
              <el-badge :value="unreadCount" :hidden="!unreadCount" :max="99">
                <el-button :icon="Bell" text circle aria-label="通知公告" />
              </el-badge>
            </template>

            <div class="notice-popover-head">
              <span class="notice-popover-title">消息中心</span>
              <el-button
                link
                type="primary"
                :disabled="!unreadCount"
                @click="handleMarkAllRead"
              >
                全部已读
              </el-button>
            </div>

            <div class="notice-tabs">
              <button
                type="button"
                class="notice-tab"
                :class="{ active: noticeTab === 'notice' }"
                @click="noticeTab = 'notice'"
              >
                校园公告
                <span v-if="noticeUnread" class="notice-tab-count">{{ noticeUnread }}</span>
              </button>
              <button
                type="button"
                class="notice-tab"
                :class="{ active: noticeTab === 'match' }"
                @click="noticeTab = 'match'"
              >
                失物匹配
                <span v-if="matchUnread" class="notice-tab-count">{{ matchUnread }}</span>
              </button>
            </div>

            <ul v-if="noticeTab === 'notice'" class="notice-list">
              <li
                v-for="item in notices"
                :key="item.id"
                class="notice-item"
                :class="{ 'is-unread': item.unread }"
                @click="openNotice(item)"
              >
                <div class="notice-item-title">
                  <span v-if="item.unread" class="notice-dot" />
                  {{ item.title }}
                </div>
                <div class="notice-item-meta">{{ item.publisher }} · {{ item.publishAt }}</div>
              </li>
            </ul>

            <ul v-else class="notice-list">
              <li v-if="matchLoading" class="notice-empty">正在加载…</li>
              <template v-else-if="matchNotifications.length">
                <NotificationMatchItem
                  v-for="row in matchNotifications"
                  :key="row.id"
                  :notification="row"
                  @read="() => {}"
                  @open="openMatchNotification"
                />
              </template>
              <li v-else class="notice-empty">暂无失物匹配提醒</li>
            </ul>

            <div class="notice-popover-foot">
              <el-button link type="primary" @click="goAllNotices">查看全部通知</el-button>
            </div>
          </el-popover>

          <el-dropdown trigger="click" @command="handleUserCommand">
            <button class="layout-user-menu" type="button">
              <span class="layout-avatar">{{ authInitial }}</span>
              <span class="layout-user-copy">
                <strong>{{ auth.name || '校园用户' }}</strong>
                <small>{{ roleLabel }}</small>
              </span>
              <el-icon class="layout-user-arrow"><ArrowDown /></el-icon>
            </button>

            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="profile" :icon="User">
                  个人中心
                </el-dropdown-item>
                <el-dropdown-item command="switch" :icon="UserFilled" divided>
                  切换账号
                </el-dropdown-item>
                <el-dropdown-item command="logout" :icon="SwitchButton">
                  退出登录
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>

          <el-dialog
            v-model="accountDialogVisible"
            title="切换账号"
            width="460px"
            append-to-body
          >
            <div class="account-switch-list">
              <button
                v-for="account in auth.accounts"
                :key="account.id"
                type="button"
                class="account-switch-item"
                :class="{ active: String(account.id) === String(auth.id) }"
                :disabled="switchingAccountId === account.id"
                @click="switchToAccount(account)"
              >
                <span class="account-switch-avatar">{{ accountInitial(account) }}</span>
                <span class="account-switch-copy">
                  <strong>{{ account.name || account.username }}</strong>
                  <small>{{ account.username }} · {{ accountRole(account) }}</small>
                </span>
                <el-tag
                  v-if="String(account.id) === String(auth.id)"
                  type="success"
                  effect="plain"
                  size="small"
                >
                  当前账号
                </el-tag>
                <span v-else class="account-switch-action">
                  {{ switchingAccountId === account.id ? '切换中…' : '切换' }}
                </span>
              </button>

              <el-empty
                v-if="!auth.accounts.length"
                description="暂无已保存的登录账号"
                :image-size="80"
              />
            </div>

            <template #footer>
              <div class="account-dialog-footer">
                <span>已保存 {{ auth.accounts.length }} / 3 个账号</span>
                <el-button type="primary" plain @click="loginAnotherAccount">
                  添加其他账号
                </el-button>
              </div>
            </template>
          </el-dialog>
        </div>
      </el-header>

      <el-main class="layout-main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>

<style scoped>
.layout {
  height: 100vh;
  background: var(--sp-canvas);
}

.layout-content {
  min-width: 0;
}

.layout-aside {
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--sp-border);
  background: #f7f9f5;
  transition: transform 180ms ease;
}

.layout-brand {
  display: flex;
  align-items: center;
  gap: 11px;
  height: 76px;
  flex: 0 0 76px;
  padding: 0 20px;
  border-bottom: 1px solid var(--sp-border);
}

.layout-logo {
  display: grid;
  width: 34px;
  height: 34px;
  flex: 0 0 34px;
  place-items: center;
  border-radius: 10px;
  background: var(--sp-primary);
  color: #fff;
  font-size: 19px;
  box-shadow: 0 5px 14px rgba(31, 107, 87, 0.18);
}

.layout-brand-copy {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.layout-brand-copy strong {
  color: var(--sp-ink);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.2;
}

.layout-brand-copy small {
  color: var(--sp-muted);
  font-size: 10px;
  font-weight: 550;
  line-height: 1.2;
}

.layout-scroll {
  flex: 1;
  min-height: 0;
}

.layout-menu {
  border-right: none;
  padding: 10px 0 18px;
}

.layout-aside-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 16px 18px;
  padding: 11px 12px;
  border: 1px solid var(--sp-border);
  border-radius: 10px;
  background: var(--sp-surface);
  color: var(--sp-muted);
  font-size: 11px;
  font-weight: 550;
}

.layout-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--sp-primary);
  box-shadow: 0 0 0 3px rgba(31, 107, 87, 0.12);
}

.layout-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 64px;
  padding: 0 var(--sp-page-gutter);
  border-bottom: 1px solid var(--sp-border);
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(12px);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.layout-breadcrumb {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  color: var(--sp-faint);
  font-size: 12px;
  font-weight: 550;
}

.layout-breadcrumb i {
  color: #bdc7c0;
  font-style: normal;
}

.layout-breadcrumb strong {
  overflow: hidden;
  color: var(--sp-text);
  font-weight: 620;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mobile-menu-button {
  display: none;
}

.layout-header-right {
  display: flex;
  align-items: center;
  gap: 14px;
}

.layout-user-menu {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 7px 4px 4px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: var(--sp-text);
  cursor: pointer;
  transition:
    background-color 160ms ease,
    border-color 160ms ease;
}

.layout-user-menu:hover {
  border-color: var(--sp-border);
  background: var(--sp-surface-soft);
}

.layout-avatar {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: 50%;
  background: var(--sp-sage);
  color: var(--sp-primary-strong);
  font-size: 14px;
  font-weight: 700;
}

.layout-user-copy {
  display: grid;
  min-width: 90px;
  gap: 1px;
  text-align: left;
}

.layout-user-copy strong {
  color: var(--sp-ink);
  font-size: 13px;
  font-weight: 650;
}

.layout-user-copy small {
  max-width: 150px;
  overflow: hidden;
  color: var(--sp-muted);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.layout-user-arrow {
  color: var(--sp-faint);
  font-size: 12px;
}

.account-switch-list {
  display: grid;
  gap: 10px;
}

.account-switch-item {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 64px;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--sp-border);
  border-radius: 8px;
  background: var(--sp-surface);
  color: var(--sp-text);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 160ms ease,
    background-color 160ms ease;
}

.account-switch-item:hover:not(:disabled),
.account-switch-item.active {
  border-color: var(--sp-primary);
  background: var(--sp-surface-soft);
}

.account-switch-item:disabled {
  cursor: wait;
  opacity: 0.7;
}

.account-switch-avatar {
  display: grid;
  width: 38px;
  height: 38px;
  flex: 0 0 38px;
  place-items: center;
  border-radius: 50%;
  background: var(--sp-sage);
  color: var(--sp-primary-strong);
  font-size: 14px;
  font-weight: 700;
}

.account-switch-copy {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 3px;
}

.account-switch-copy strong {
  overflow: hidden;
  color: var(--sp-ink);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-switch-copy small {
  overflow: hidden;
  color: var(--sp-muted);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-switch-action {
  flex: 0 0 auto;
  color: var(--sp-primary);
  font-size: 12px;
  font-weight: 600;
}

.account-dialog-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.account-dialog-footer > span {
  color: var(--sp-faint);
  font-size: 11px;
}

.layout-main {
  overflow: auto;
  background: var(--sp-canvas);
  padding: 26px var(--sp-page-gutter) 32px;
}

.mobile-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(15, 23, 42, 0.38);
}

@media (max-width: 900px) {
  .layout-aside {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 1001;
    width: 244px !important;
    transform: translateX(-100%);
  }

  .layout-aside.is-mobile-open {
    transform: translateX(0);
  }

  .mobile-menu-button {
    display: inline-flex;
  }

  .layout-header {
    padding: 0 16px;
  }

  .layout-user-copy,
  .layout-user-arrow {
    display: none;
  }

  .layout-main {
    padding: 18px 16px 24px;
  }

  .layout-breadcrumb {
    overflow: hidden;
    max-width: 170px;
  }

  .layout-breadcrumb span,
  .layout-breadcrumb i {
    display: none;
  }
}
</style>

<style>
.notice-popover.el-popover {
  padding: 14px;
  border: 1px solid var(--sp-border);
  border-radius: 14px;
  box-shadow: var(--sp-shadow-float);
}

.notice-popover .notice-popover-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 4px 12px;
  border-bottom: 1px solid var(--sp-border);
}

.notice-popover .notice-popover-title {
  font-size: 15px;
  font-weight: 650;
}

.notice-popover .notice-list {
  max-height: 320px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.notice-popover .notice-tabs {
  display: flex;
  gap: 6px;
  padding: 10px 4px;
  border-bottom: 1px solid var(--sp-border);
}

.notice-popover .notice-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 12px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--sp-muted);
  font-size: 12px;
  font-weight: 560;
  cursor: pointer;
}

.notice-popover .notice-tab:hover {
  background: var(--sp-surface-soft);
}

.notice-popover .notice-tab.active {
  border-color: var(--sp-border);
  background: var(--sp-surface-tint);
  color: var(--sp-primary-strong);
  font-weight: 650;
}

.notice-popover .notice-tab-count {
  min-width: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--sp-amber, #d9963f);
  color: #fff;
  font-size: 10px;
  line-height: 16px;
  text-align: center;
}

.notice-popover .notice-empty {
  padding: 28px 8px;
  color: var(--sp-muted);
  font-size: 12px;
  text-align: center;
}

.notice-popover .notice-item {
  padding: 12px 6px;
  border-bottom: 1px solid #edf1ee;
  cursor: pointer;
}

.notice-popover .notice-item:hover {
  background: var(--sp-surface-soft);
}

.notice-popover .notice-item-title {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--sp-text);
  font-size: 13px;
  line-height: 1.55;
}

.notice-popover .notice-item.is-unread .notice-item-title {
  color: var(--sp-ink);
  font-weight: 600;
}

.notice-popover .notice-dot {
  width: 6px;
  height: 6px;
  flex: 0 0 6px;
  border-radius: 50%;
  background: var(--sp-amber);
}

.notice-popover .notice-item-meta {
  margin-top: 5px;
  color: var(--sp-muted);
  font-size: 12px;
}

.notice-popover .notice-popover-foot {
  padding-top: 12px;
  border-top: 1px solid var(--sp-border);
  text-align: center;
}
</style>

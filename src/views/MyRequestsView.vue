<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Bell } from '@element-plus/icons-vue'
import PageContainer from '../components/PageContainer.vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { ElMessageBox } from 'element-plus/es/components/message-box/index'
import { cancelRequest, listMyRequests, listServiceNotifications } from '../api/svc'

const activeTab = ref('all')
const requests = ref([])
const notifyList = ref([])
const notifyCount = ref(0)
const loading = ref(false)
const notifyVisible = ref(false)
const now = ref(Date.now())
let tickHandle = null

/** 进行中 = 已提交/校验中/待审批/处理中；其余视为已办结 */
const ACTIVE_STATUS = [1, 2, 3, 4]

const statusType = {
  0: 'info',
  1: 'warning',
  2: 'primary',
  3: 'primary',
  4: 'primary',
  5: 'success',
  6: 'danger',
  7: 'info'
}

onMounted(async () => {
  await load()
  tickHandle = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onBeforeUnmount(() => {
  if (tickHandle) clearInterval(tickHandle)
})

async function load() {
  loading.value = true
  try {
    const data = await listMyRequests()
    requests.value = data?.requests || []
    notifyCount.value = data?.notifyCount || 0
  } catch {
    requests.value = []
    ElMessage.warning('申请接口未连通，暂时拿不到你的申请')
  } finally {
    loading.value = false
  }
}

const filtered = computed(() => {
  if (activeTab.value === 'doing') {
    return requests.value.filter((r) => ACTIVE_STATUS.includes(r.status))
  }
  if (activeTab.value === 'done') {
    return requests.value.filter((r) => !ACTIVE_STATUS.includes(r.status))
  }
  return requests.value
})

/** deadline 是后端按 SLA 快照算好落库的，前端只做展示，不再自己加时限 */
function secondsLeft(row) {
  if (!row.deadline) return null
  const deadline = new Date(String(row.deadline).replace(' ', 'T')).getTime()
  if (Number.isNaN(deadline)) return null
  return Math.floor((deadline - now.value) / 1000)
}

function pad(n) {
  return String(n).padStart(2, '0')
}

function countdownText(row) {
  const left = secondsLeft(row)
  if (left === null) return '—'
  const abs = Math.abs(left)
  const days = Math.floor(abs / 86400)
  const hours = Math.floor((abs % 86400) / 3600)
  const minutes = Math.floor((abs % 3600) / 60)
  const seconds = abs % 60
  const text = days > 0
    ? `${days} 天 ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  return left < 0 ? `已超时 ${text}` : text
}

function isOverdue(row) {
  if (row.overdue) return true
  const left = secondsLeft(row)
  return left !== null && left < 0
}

const current = ref(null)
const drawerVisible = ref(false)

function openDetail(row) {
  current.value = row
  drawerVisible.value = true
}

async function handleCancel(row) {
  try {
    await ElMessageBox.confirm(`确定要撤销申请 ${row.requestNo} 吗？`, '撤销确认', { type: 'warning' })
  } catch {
    return
  }
  try {
    await cancelRequest(row.id)
    ElMessage.success('申请已撤销')
    drawerVisible.value = false
    await load()
  } catch (error) {
    ElMessage.error(error?.message || '撤销失败')
  }
}

async function openNotifications() {
  try {
    notifyList.value = (await listServiceNotifications()) || []
  } catch {
    notifyList.value = []
    ElMessage.warning('通知接口未连通')
  }
  notifyVisible.value = true
}

const notifyTypeText = {
  SUBMITTED: '已提交',
  NEAR_DEADLINE: '即将到期',
  OVERDUE: '已超时',
  RESPONDED: '已响应'
}

const notifyTypeStyle = {
  SUBMITTED: 'warning',
  NEAR_DEADLINE: 'warning',
  OVERDUE: 'danger',
  RESPONDED: 'success'
}
</script>

<template>
  <PageContainer>
    <div class="page-head">
      <div>
        <h2 class="page-title">我的申请</h2>
        <p class="page-desc">申请单由后端生成，最晚响应时间按事项 SLA 在提交时锁定，超时由后台定时任务自动催办。</p>
      </div>
      <div class="head-actions">
        <el-button :icon="Bell" @click="openNotifications">
          通知 {{ notifyCount }}
        </el-button>
        <el-button :loading="loading" @click="load">刷新</el-button>
      </div>
    </div>

    <div class="panel">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="全部" name="all" />
        <el-tab-pane label="进行中" name="doing" />
        <el-tab-pane label="已办结" name="done" />
      </el-tabs>

      <el-empty v-if="!filtered.length" description="这里还没有申请记录，去服务事项里提交一项试试" />

      <el-table v-else :data="filtered" border>
        <el-table-column prop="requestNo" label="申请编号" width="200" />
        <el-table-column prop="itemName" label="事项" width="140" />
        <el-table-column prop="department" label="承办部门" width="150" />
        <el-table-column prop="submitTime" label="提交时间" width="170" />
        <el-table-column label="最晚响应" width="170">
          <template #default="{ row }">{{ row.deadline || '—' }}</template>
        </el-table-column>
        <el-table-column label="剩余时间" width="150">
          <template #default="{ row }">
            <span :class="{ 'countdown-danger': isOverdue(row) }">{{ countdownText(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="110">
          <template #default="{ row }">
            <el-tag :type="statusType[row.status]" size="small" effect="plain">
              {{ row.statusText }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="150">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row)">查看详情</el-button>
            <el-button
              v-if="ACTIVE_STATUS.includes(row.status)"
              link
              type="danger"
              @click="handleCancel(row)"
            >
              撤销
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-drawer v-model="drawerVisible" title="申请详情" size="520px">
      <template v-if="current">
        <el-descriptions :column="1" border>
          <el-descriptions-item label="申请编号">{{ current.requestNo }}</el-descriptions-item>
          <el-descriptions-item label="事项">{{ current.itemName }}</el-descriptions-item>
          <el-descriptions-item label="承办部门">{{ current.department }}</el-descriptions-item>
          <el-descriptions-item label="提交时间">{{ current.submitTime }}</el-descriptions-item>
          <el-descriptions-item label="最晚响应">{{ current.deadline }}</el-descriptions-item>
          <el-descriptions-item label="时限">{{ current.slaHours }} 小时</el-descriptions-item>
          <el-descriptions-item label="剩余时间">
            <span :class="{ 'countdown-danger': isOverdue(current) }">{{ countdownText(current) }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="当前状态">{{ current.statusText }}</el-descriptions-item>
          <el-descriptions-item label="摘要">{{ current.summary || '—' }}</el-descriptions-item>
        </el-descriptions>

        <div v-if="ACTIVE_STATUS.includes(current.status)" class="drawer-foot">
          <el-button type="danger" plain @click="handleCancel(current)">撤销申请</el-button>
        </div>
      </template>
    </el-drawer>

    <el-drawer v-model="notifyVisible" title="我的通知" size="480px">
      <el-empty v-if="!notifyList.length" description="还没有通知" />
      <el-timeline v-else>
        <el-timeline-item
          v-for="item in notifyList"
          :key="item.id"
          :timestamp="item.createTime"
          placement="top"
        >
          <div class="notify-head">
            <el-tag :type="notifyTypeStyle[item.notifyType] || 'info'" size="small" effect="plain">
              {{ notifyTypeText[item.notifyType] || item.notifyType }}
            </el-tag>
            <strong>{{ item.title }}</strong>
          </div>
          <p class="notify-body">{{ item.content }}</p>
          <p class="notify-no">{{ item.requestNo }}</p>
        </el-timeline-item>
      </el-timeline>
    </el-drawer>
  </PageContainer>
</template>

<style scoped>
.panel {
  padding: 18px 22px 22px;
}

.head-actions {
  display: flex;
  gap: 8px;
}

.countdown-danger {
  color: var(--el-color-danger);
  font-weight: 620;
}

.drawer-foot {
  margin-top: 20px;
}

.notify-head {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--sp-ink);
}

.notify-body {
  margin: 6px 0 4px;
  color: var(--sp-muted);
  font-size: 12px;
  line-height: 1.6;
}

.notify-no {
  margin: 0;
  color: var(--sp-faint);
  font-size: 11px;
}

:deep(.el-descriptions__label) {
  width: 116px;
  color: var(--sp-muted);
  font-weight: 600;
}

:deep(.el-timeline-item__timestamp) {
  color: var(--sp-faint);
  font-size: 11px;
}
</style>

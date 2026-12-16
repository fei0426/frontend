<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  ArrowRight,
  Calendar,
  Document,
  Grid,
  Reading,
  Search,
  Tickets,
  Tools,
  Timer
} from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus/es/components/message/index'

import { serviceCategories, serviceItems } from '../mock/services'
import { TIMER_INTERVALS, useTicker } from '../composables/useTicker'

const router = useRouter()

/* ----------------------------- 定时器配置 ----------------------------- */

const TIMER_KEY = 'studypal:services:timer'
const DEFAULT_TIMER = { enabled: true, interval: 30, notifySla: true }

function loadTimerConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(TIMER_KEY) || 'null')
    return { ...DEFAULT_TIMER, ...(saved || {}) }
  } catch {
    return { ...DEFAULT_TIMER }
  }
}

const timerConfig = reactive(loadTimerConfig())
const timerDialog = ref(false)
const lastSyncAt = ref(new Date())
const refreshToken = ref(0)
const notifiedIds = ref(new Set())

const ticker = useTicker(timerConfig.interval, () => {
  lastSyncAt.value = new Date()
  refreshToken.value += 1
  if (timerConfig.notifySla) warnNearDeadline()
})

if (!timerConfig.enabled) ticker.pause()

// 配置改动即时生效并持久化，刷新页面后仍是同一套参数
watch(
  timerConfig,
  (value) => {
    localStorage.setItem(TIMER_KEY, JSON.stringify(value))
    ticker.updateInterval(value.interval)
    if (value.enabled) ticker.resume()
    else ticker.pause()
  },
  { deep: true }
)

/* ----------------------------- 列表与筛选 ----------------------------- */

const keyword = ref('')
const category = ref('all')

const categoryIcons = {
  life: Tools,
  academic: Reading,
  place: Calendar,
  other: Document
}

const list = computed(() => {
  // 依赖 refreshToken：定时器每触发一次就让列表重新计算，体现“自动刷新”
  refreshToken.value
  const kw = keyword.value.trim()
  return serviceItems.filter((item) => {
    const matchCategory = category.value === 'all' || item.category === category.value
    const matchKeyword =
      !kw ||
      item.name.includes(kw) ||
      item.summary.includes(kw) ||
      item.department.includes(kw)
    return matchCategory && matchKeyword
  })
})

const timerStatus = computed(() => {
  if (!timerConfig.enabled) return '定时器已关闭'
  const last = lastSyncAt.value
  const pad = (n) => String(n).padStart(2, '0')
  return `每 ${timerConfig.interval} 秒刷新 · 上次 ${pad(last.getHours())}:${pad(
    last.getMinutes()
  )}:${pad(last.getSeconds())} · 还剩 ${ticker.remaining.value} 秒 · 已执行 ${
    ticker.runCount.value
  } 次`
})

/* ----------------------------- 办理时限（SLA） ----------------------------- */

/** 把“48 小时内响应”“3 个工作日内办结”统一换算成小时 */
function slaHours(sla) {
  if (!sla) return null
  const workday = sla.match(/(\d+)\s*个?工作日/)
  if (workday) return Number(workday[1]) * 8
  const hour = sla.match(/(\d+)\s*小时/)
  if (hour) return Number(hour[1])
  const day = sla.match(/(\d+)\s*天/)
  if (day) return Number(day[1]) * 24
  return null
}

/** 若此刻提交，最晚响应时间 = 当前时刻 + 时限；随定时器刷新实时前移 */
function latestResponseText(item) {
  const hours = slaHours(item.sla)
  if (!hours) return ''
  const deadline = new Date(Date.now() + hours * 3600 * 1000)
  const pad = (n) => String(n).padStart(2, '0')
  return `${deadline.getMonth() + 1}-${pad(deadline.getDate())} ${pad(
    deadline.getHours()
  )}:${pad(deadline.getMinutes())}`
}

function warnNearDeadline() {
  const urgent = serviceItems.filter(
    (item) => (slaHours(item.sla) ?? 999) <= 24 && !notifiedIds.value.has(item.id)
  )
  if (!urgent.length) return
  urgent.forEach((item) => notifiedIds.value.add(item.id))
  ElMessage.warning(`${urgent.length} 项服务的办理时限在 24 小时内，建议优先处理`)
}

/* ----------------------------- 交互 ----------------------------- */

function goApply(item) {
  router.push(`/services/${item.id}/apply`)
}

function refreshNow() {
  ticker.triggerNow()
  ElMessage.success('已手动刷新服务事项')
}
</script>

<template>
  <div class="services-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">服务事项</h1>
        <p class="page-desc">
          按办理场景浏览校园服务。选择事项后填写材料，并在“我的申请”中跟踪处理进度。
        </p>
      </div>
      <div class="head-actions">
        <el-button :icon="Timer" @click="timerDialog = true">定时器</el-button>
        <el-button :icon="Tickets" @click="router.push('/my-requests')">我的申请</el-button>
      </div>
    </header>

    <div class="timer-bar" :class="{ off: !timerConfig.enabled }">
      <span class="timer-dot" />
      <span>{{ timerStatus }}</span>
      <el-button link type="primary" @click="refreshNow">立即刷新</el-button>
    </div>

    <section class="service-toolbar panel">
      <div class="service-toolbar-head">
        <div>
          <h2>找到要办的事</h2>
          <p>共 {{ serviceItems.length }} 项服务，当前显示 {{ list.length }} 项</p>
        </div>
        <el-input
          v-model="keyword"
          :prefix-icon="Search"
          placeholder="搜索事项名称、办理部门"
          clearable
          class="service-search"
        />
      </div>

      <div class="filter-row" role="group" aria-label="服务分类">
        <button
          v-for="item in serviceCategories"
          :key="item.key"
          type="button"
          class="filter-pill"
          :class="{ active: category === item.key }"
          @click="category = item.key"
        >
          {{ item.label }}
        </button>
      </div>
    </section>

    <el-empty v-if="!list.length" description="没有找到匹配的服务事项">
      <el-button @click="keyword = ''; category = 'all'">清除筛选</el-button>
    </el-empty>

    <section v-else class="service-list" aria-live="polite">
      <article v-for="item in list" :key="item.id" class="service-row">
        <div class="service-icon">
          <el-icon><component :is="categoryIcons[item.category] || Grid" /></el-icon>
        </div>

        <div class="service-copy">
          <div class="service-title-line">
            <h2>{{ item.name }}</h2>
            <el-tag type="info" effect="plain">{{ item.department }}</el-tag>
          </div>
          <p>{{ item.summary }}</p>
          <div class="service-meta">
            <span><strong>所需材料</strong>{{ item.materials }}</span>
            <span><strong>办理时限</strong>{{ item.sla }}</span>
            <span v-if="latestResponseText(item)" class="sla-deadline">
              <strong>若现在提交</strong>{{ latestResponseText(item) }} 前响应
            </span>
          </div>
        </div>

        <button type="button" class="service-action" @click="goApply(item)">
          去办理
          <el-icon><ArrowRight /></el-icon>
        </button>
      </article>
    </section>

    <el-dialog v-model="timerDialog" title="定时器设置" width="460px">
      <div class="timer-form">
        <div class="timer-item">
          <div>
            <h3>自动刷新列表</h3>
            <p>按设定间隔重新计算服务事项与办理时限，答辩时可在页面直接演示。</p>
          </div>
          <el-switch v-model="timerConfig.enabled" />
        </div>

        <div class="timer-item">
          <div>
            <h3>刷新间隔</h3>
            <p>间隔越短，办理时限的“最晚响应时间”更新越频繁。</p>
          </div>
          <el-select v-model="timerConfig.interval" style="width: 120px" :disabled="!timerConfig.enabled">
            <el-option v-for="sec in TIMER_INTERVALS" :key="sec" :label="`${sec} 秒`" :value="sec" />
          </el-select>
        </div>

        <div class="timer-item">
          <div>
            <h3>时限提醒</h3>
            <p>办理时限在 24 小时内的服务事项，刷新时弹出一次提醒。</p>
          </div>
          <el-switch v-model="timerConfig.notifySla" :disabled="!timerConfig.enabled" />
        </div>

        <p class="timer-note">
          配置保存在浏览器本地（localStorage: studypal:services:timer），刷新页面后仍然生效。
          当前状态：{{ timerStatus }}
        </p>
      </div>
      <template #footer>
        <el-button @click="timerDialog = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.services-page {
  max-width: 1480px;
  margin: 0 auto;
}

.head-actions {
  display: flex;
  gap: 8px;
}

.timer-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
  padding: 8px 14px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-control);
  background: var(--sp-sage);
  color: var(--sp-primary-strong);
  font-size: 12px;
}

.timer-bar.off {
  background: #f6f6f4;
  color: var(--sp-muted);
}

.timer-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--sp-primary);
  box-shadow: 0 0 0 3px rgba(30, 110, 80, 0.12);
}

.timer-bar.off .timer-dot {
  background: #b9b9b2;
  box-shadow: none;
}

.service-toolbar {
  margin-bottom: 20px;
  padding: 20px 22px;
}

.service-toolbar-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
}

.service-toolbar-head h2 {
  margin: 0 0 4px;
  color: var(--sp-ink);
  font-size: 17px;
  font-weight: 650;
}

.service-toolbar-head p {
  margin: 0;
  color: var(--sp-muted);
  font-size: 12px;
}

.service-search {
  width: 320px;
}

.filter-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid #edf1ee;
}

.filter-pill {
  min-height: 32px;
  padding: 6px 13px;
  border: 1px solid var(--sp-border);
  border-radius: 999px;
  background: var(--sp-surface);
  color: var(--sp-muted);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition:
    border-color 160ms ease,
    background-color 160ms ease,
    color 160ms ease;
}

.filter-pill:hover {
  border-color: var(--sp-primary);
  color: var(--sp-primary);
}

.filter-pill.active {
  border-color: var(--sp-primary);
  background: var(--sp-sage);
  color: var(--sp-primary-strong);
}

.service-list {
  display: grid;
  gap: 10px;
}

.service-row {
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px;
  padding: 18px 20px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-panel);
  background: var(--sp-surface);
  transition:
    border-color 160ms ease,
    background-color 160ms ease;
}

.service-row:hover {
  border-color: var(--sp-border-strong);
  background: #fbfcfa;
}

.service-icon {
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  border-radius: 11px;
  background: var(--sp-sage);
  color: var(--sp-primary-strong);
  font-size: 20px;
}

.service-copy {
  min-width: 0;
}

.service-title-line {
  display: flex;
  align-items: center;
  gap: 10px;
}

.service-title-line h2 {
  margin: 0;
  color: var(--sp-ink);
  font-size: 15px;
  font-weight: 650;
}

.service-copy > p {
  max-width: 820px;
  margin: 6px 0 10px;
  color: var(--sp-muted);
  font-size: 12px;
  line-height: 1.6;
}

.service-meta {
  display: flex;
  gap: 24px;
  flex-wrap: wrap;
  color: var(--sp-muted);
  font-size: 11px;
}

.service-meta strong {
  margin-right: 7px;
  color: var(--sp-text);
  font-weight: 620;
}

.sla-deadline {
  color: var(--sp-primary-strong);
}

.service-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 7px 13px;
  border: 1px solid var(--sp-border-strong);
  border-radius: var(--sp-radius-control);
  background: var(--sp-surface);
  color: var(--sp-primary-strong);
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition:
    border-color 160ms ease,
    background-color 160ms ease;
}

.service-action:hover {
  border-color: var(--sp-primary);
  background: var(--sp-sage);
}

.timer-form {
  display: grid;
  gap: 16px;
}

.timer-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding-bottom: 14px;
  border-bottom: 1px solid #eef1ee;
}

.timer-item h3 {
  margin: 0 0 4px;
  color: var(--sp-ink);
  font-size: 14px;
  font-weight: 620;
}

.timer-item p {
  margin: 0;
  max-width: 300px;
  color: var(--sp-muted);
  font-size: 12px;
  line-height: 1.5;
}

.timer-note {
  margin: 0;
  color: var(--sp-muted);
  font-size: 11px;
  line-height: 1.6;
}

@media (max-width: 1280px) {
  .service-row {
    grid-template-columns: 44px minmax(0, 1fr);
  }

  .service-action {
    grid-column: 2;
    justify-self: end;
  }
}
</style>

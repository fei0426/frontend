<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { FullScreen, Refresh } from '@element-plus/icons-vue'

import { getDashboardOverview } from '../api/dashboard'
import TrendChart from '../components/dashboard/TrendChart.vue'
import BarRank from '../components/dashboard/BarRank.vue'
import DonutChart from '../components/dashboard/DonutChart.vue'
import FunnelChart from '../components/dashboard/FunnelChart.vue'

// 设计稿尺寸：整块大屏按 1600 x 900 排版，再等比缩放到容器里，
// 这样 1920 / 1440 / 1366 分辨率和全屏投屏下版式都不会错位。
const DESIGN_WIDTH = 1600
const DESIGN_HEIGHT = 900

const shellRef = ref(null)
const overview = ref(null)
const loading = ref(false)
const errorMsg = ref('')
const autoRefresh = ref(true)
const isFullscreen = ref(false)
const scale = ref(1)
const offset = ref({ left: 0, top: 0 })

let observer = null
let timer = null

const cards = computed(() => overview.value?.cards || [])
const emptyTrend = { labels: [], primary: [], secondary: [] }
const svcTrend = computed(() => overview.value?.svcTrend || emptyTrend)
const qaTrend = computed(() => overview.value?.qaTrend || emptyTrend)
const svcByItem = computed(() => overview.value?.svcByItem || [])
const svcFunnel = computed(() => overview.value?.svcFunnel || [])
const lostByCategory = computed(() => overview.value?.lostByCategory || [])
const lostByStatus = computed(() => overview.value?.lostByStatus || [])
const qaTopDocs = computed(() => overview.value?.qaTopDocs || [])
const loanStatus = computed(() => overview.value?.loanStatus || [])
const txnSummary = computed(() => overview.value?.txnSummary || [])
const hotBooks = computed(() => overview.value?.hotBooks || [])
const latestRequests = computed(() => (overview.value?.latestRequests || []).slice(0, 5))
const recentLogins = computed(() => (overview.value?.recentLogins || []).slice(0, 5))
const updatedAt = computed(() => overview.value?.updatedAt || '--')

const svcSeries = computed(() => [
  { name: '提交', color: '#1f6b57', values: svcTrend.value.primary || [] },
  { name: '完成', color: '#c78b3d', values: svcTrend.value.secondary || [] }
])

const qaSeries = computed(() => [
  { name: '提问', color: '#4f6f9f', values: qaTrend.value.primary || [] }
])

const txnMap = computed(() => {
  const map = {}
  txnSummary.value.forEach((item) => {
    map[item.name] = item.value
  })
  return map
})

const stageStyle = computed(() => ({
  width: `${DESIGN_WIDTH}px`,
  height: `${DESIGN_HEIGHT}px`,
  transform: `scale(${scale.value})`,
  left: `${offset.value.left}px`,
  top: `${offset.value.top}px`
}))

function measure() {
  const el = shellRef.value
  if (!el) return
  const width = el.clientWidth
  const height = el.clientHeight
  if (!width || !height) return
  const next = Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT)
  scale.value = Number(next.toFixed(4)) || 1
  offset.value = {
    left: Math.max(0, (width - DESIGN_WIDTH * scale.value) / 2),
    top: Math.max(0, (height - DESIGN_HEIGHT * scale.value) / 2)
  }
}

async function load(silent = false) {
  if (!silent) loading.value = true
  try {
    overview.value = await getDashboardOverview()
    errorMsg.value = ''
  } catch (error) {
    // 轮询失败时保留上一屏数据，只有首屏失败才展示错误态，避免大屏闪成空白
    if (!overview.value) {
      errorMsg.value = error.message || '大屏数据加载失败'
    }
  } finally {
    loading.value = false
  }
}

function startTimer() {
  stopTimer()
  if (!autoRefresh.value) return
  timer = window.setInterval(() => {
    if (document.visibilityState === 'visible') load(true)
  }, 30000)
}

function stopTimer() {
  if (timer) {
    window.clearInterval(timer)
    timer = null
  }
}

function toggleFullscreen() {
  const el = shellRef.value
  if (!el) return
  if (document.fullscreenElement) {
    document.exitFullscreen?.()
  } else {
    el.requestFullscreen?.()
  }
}

function handleFullscreenChange() {
  isFullscreen.value = document.fullscreenElement === shellRef.value
  // 全屏后容器尺寸变化，ResizeObserver 之外再补一次，避免首帧缩放不对
  window.setTimeout(measure, 60)
}

function statusTone(status) {
  if (status === '已完成') return 'success'
  if (status === '已驳回') return 'danger'
  if (status === '已撤销') return 'muted'
  if (status === '处理中' || status === '待审批') return 'warn'
  return 'info'
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString('zh-CN')
}

watch(autoRefresh, startTimer)

onMounted(() => {
  load()
  startTimer()
  measure()
  observer = new ResizeObserver(measure)
  if (shellRef.value) observer.observe(shellRef.value)
  document.addEventListener('fullscreenchange', handleFullscreenChange)
})

onBeforeUnmount(() => {
  stopTimer()
  observer?.disconnect()
  observer = null
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
})
</script>

<template>
  <div ref="shellRef" class="data-screen">
    <div class="screen-stage" :style="stageStyle">
      <header class="screen-head">
        <div class="head-main">
          <span class="head-badge">LIVE</span>
          <div class="head-copy">
            <h1>校园服务运营数据大屏</h1>
            <p>服务事项 · 失物招领 · 智能问答 · 知识库 · 校园卡 实时运营指标</p>
          </div>
        </div>

        <div class="head-tools">
          <div class="update-time">
            <span>数据更新</span>
            <strong>{{ updatedAt }}</strong>
          </div>
          <label class="auto-refresh">
            <el-switch v-model="autoRefresh" size="small" />
            <span>30s 自动刷新</span>
          </label>
          <el-button size="small" :icon="Refresh" :loading="loading" @click="load()">
            刷新
          </el-button>
          <el-button size="small" :icon="FullScreen" @click="toggleFullscreen">
            {{ isFullscreen ? '退出全屏' : '全屏' }}
          </el-button>
        </div>
      </header>

      <div v-if="errorMsg" class="screen-error">
        <p>{{ errorMsg }}</p>
        <el-button type="primary" :icon="Refresh" @click="load()">重新加载</el-button>
      </div>

      <div v-else class="screen-grid">
        <section class="kpi-row">
          <article
            v-for="card in cards"
            :key="card.key"
            class="kpi-card"
            :class="card.key"
          >
            <div class="kpi-top">
              <span>{{ card.label }}</span>
              <i class="kpi-dot" />
            </div>
            <div class="kpi-value">
              {{ formatNumber(card.value) }}<em>{{ card.unit }}</em>
            </div>
            <p class="kpi-hint">{{ card.hint }}</p>
          </article>
          <article v-if="!cards.length" class="kpi-card is-empty">
            <p class="kpi-hint">暂无统计数据</p>
          </article>
        </section>

        <section class="s-panel span4">
          <div class="panel-head">
            <h3>服务申请趋势</h3>
            <span>近 7 天 · 提交 / 完成</span>
          </div>
          <TrendChart
            :labels="svcTrend.labels"
            :series="svcSeries"
            unit=" 单"
          />
        </section>

        <section class="s-panel span4">
          <div class="panel-head">
            <h3>服务事项分布</h3>
            <span>Top 6 · 累计申请</span>
          </div>
          <BarRank :data="svcByItem" unit=" 单" tone="primary" />
        </section>

        <section class="s-panel span4">
          <div class="panel-head">
            <h3>申请流转漏斗</h3>
            <span>平均办结 {{ overview?.svcAvgHours || 0 }} 小时</span>
          </div>
          <FunnelChart :data="svcFunnel" unit=" 单" />
        </section>

        <section class="s-panel span4">
          <div class="panel-head">
            <h3>失物招领分类</h3>
            <span>全量在架信息</span>
          </div>
          <DonutChart :data="lostByCategory" center-label="条在架" :size="112" />
          <div class="chip-row">
            <span v-for="item in lostByStatus" :key="item.name" class="chip">
              {{ item.name }} <strong>{{ item.value }}</strong>
            </span>
          </div>
        </section>

        <section class="s-panel span4">
          <div class="panel-head">
            <h3>智能问答活跃度</h3>
            <span>近 7 天 · 提问量</span>
          </div>
          <TrendChart :labels="qaTrend.labels" :series="qaSeries" unit=" 条" />
          <div class="chip-row">
            <span class="chip warn">
              无答案率 <strong>{{ overview?.qaNoAnswerRate || '0%' }}</strong>
            </span>
            <span class="chip">知识文档 {{ formatNumber(cards.find((item) => item.key === 'kb')?.value) }} 篇</span>
          </div>
        </section>

        <section class="s-panel span4">
          <div class="panel-head">
            <h3>知识库引用热点</h3>
            <span>Top 5 · 引用次数</span>
          </div>
          <BarRank :data="qaTopDocs" unit=" 次" tone="info" />
        </section>

        <section class="s-panel span3">
          <div class="panel-head">
            <h3>图书借阅</h3>
            <span>借阅状态</span>
          </div>
          <DonutChart :data="loanStatus" center-label="册" :size="100" />
        </section>

        <section class="s-panel span3">
          <div class="panel-head">
            <h3>校园卡近 7 天</h3>
            <span>收支概览</span>
          </div>
          <div class="txn-row">
            <div class="txn-block">
              <span>消费金额</span>
              <strong>{{ formatNumber(txnMap['消费金额（元）']) }}<em>元</em></strong>
            </div>
            <div class="txn-block">
              <span>充值金额</span>
              <strong>{{ formatNumber(txnMap['充值金额（元）']) }}<em>元</em></strong>
            </div>
          </div>
          <ul class="mini-list">
            <li v-for="book in hotBooks.slice(0, 3)" :key="book.name">
              <span class="mini-name">{{ book.name }}</span>
              <span class="mini-value">{{ book.value }} 次</span>
            </li>
            <li v-if="!hotBooks.length" class="mini-empty">暂无借阅记录</li>
          </ul>
        </section>

        <section class="s-panel span3">
          <div class="panel-head">
            <h3>最近登录</h3>
            <span>系统账号</span>
          </div>
          <ul class="log-list">
            <li v-for="(item, index) in recentLogins" :key="`${item.username}-${index}`">
              <i class="log-dot" :class="item.result" />
              <span class="log-main">
                <strong>{{ item.realName || item.username }}</strong>
                <small>{{ item.username }}</small>
              </span>
              <span class="log-time">{{ item.loginTime }}</span>
            </li>
            <li v-if="!recentLogins.length" class="mini-empty">暂无登录记录</li>
          </ul>
        </section>

        <section class="s-panel span3">
          <div class="panel-head">
            <h3>最新服务申请</h3>
            <span>实时受理</span>
          </div>
          <ul class="req-list">
            <li v-for="row in latestRequests" :key="row.requestNo">
              <span class="req-name" :title="row.itemName">{{ row.itemName }}</span>
              <span class="req-applicant">{{ row.applicant }}</span>
              <span class="req-status" :class="statusTone(row.status)">{{ row.status }}</span>
              <span class="req-time">{{ row.submitTime }}</span>
            </li>
            <li v-if="!latestRequests.length" class="mini-empty">暂无申请记录</li>
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.data-screen {
  position: relative;
  width: 100%;
  height: calc(100vh - 122px);
  overflow: hidden;
  border: 1px solid var(--sp-border);
  border-radius: 14px;
  background:
    radial-gradient(1200px 480px at 8% -10%, #e9f2ec 0%, rgba(233, 242, 236, 0) 62%),
    radial-gradient(900px 420px at 96% 4%, #eef2f9 0%, rgba(238, 242, 249, 0) 58%),
    linear-gradient(180deg, #fbfdfa 0%, #f4f8f4 100%);
}

.data-screen:fullscreen {
  max-width: none;
  width: 100vw;
  height: 100vh;
  min-height: 0;
  border: 0;
  border-radius: 0;
}

.screen-stage {
  position: absolute;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  transform-origin: top left;
}

.screen-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  height: 54px;
  flex: 0 0 54px;
  padding: 0 20px;
  border: 1px solid var(--sp-border);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.86);
  box-shadow: 0 1px 0 rgba(23, 35, 30, 0.02);
}

.head-main {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.head-badge {
  padding: 4px 9px;
  border-radius: 6px;
  background: var(--sp-sage);
  color: var(--sp-primary-strong);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.head-copy h1 {
  margin: 0;
  color: var(--sp-ink);
  font-size: 21px;
  font-weight: 700;
  line-height: 1.2;
}

.head-copy p {
  margin: 3px 0 0;
  color: var(--sp-muted);
  font-size: 12px;
}

.head-tools {
  display: flex;
  align-items: center;
  gap: 14px;
  flex: 0 0 auto;
}

.update-time {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.update-time span {
  color: var(--sp-faint);
  font-size: 11px;
}

.update-time strong {
  color: var(--sp-text);
  font-size: 12px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.auto-refresh {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--sp-muted);
  font-size: 12px;
  cursor: pointer;
}

.screen-grid {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  grid-template-rows: 100px 1.28fr 1fr 1.02fr;
  gap: 14px;
  flex: 1;
  min-height: 0;
}

.screen-error {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  color: var(--sp-muted);
  font-size: 14px;
}

.kpi-row {
  display: grid;
  grid-column: span 12;
  grid-template-columns: repeat(8, 1fr);
  gap: 12px;
  min-height: 0;
}

.kpi-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  padding: 13px 15px;
  border: 1px solid var(--sp-border);
  border-radius: 12px;
  background: var(--sp-surface);
  overflow: hidden;
}

.kpi-card.is-empty {
  grid-column: span 8;
  align-items: center;
  justify-content: center;
}

.kpi-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--sp-muted);
  font-size: 12px;
  font-weight: 560;
}

.kpi-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--sp-primary);
  box-shadow: 0 0 0 3px rgba(31, 107, 87, 0.12);
}

.kpi-value {
  color: var(--sp-ink);
  font-size: 27px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.05;
}

.kpi-value em {
  margin-left: 4px;
  color: var(--sp-faint);
  font-size: 11px;
  font-style: normal;
  font-weight: 500;
}

.kpi-hint {
  overflow: hidden;
  color: var(--sp-muted);
  font-size: 11px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kpi-card.login .kpi-dot {
  background: var(--sp-info);
  box-shadow: 0 0 0 3px rgba(79, 111, 159, 0.14);
}

.kpi-card.todo .kpi-dot,
.kpi-card.notice .kpi-dot {
  background: var(--sp-amber);
  box-shadow: 0 0 0 3px rgba(199, 139, 61, 0.16);
}

.kpi-card.lost .kpi-dot {
  background: var(--sp-danger);
  box-shadow: 0 0 0 3px rgba(199, 75, 75, 0.14);
}

.kpi-card.kb .kpi-dot,
.kpi-card.qa .kpi-dot {
  background: var(--sp-primary);
}

.s-panel {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  gap: 10px;
  padding: 13px 15px;
  border: 1px solid var(--sp-border);
  border-radius: 12px;
  background: var(--sp-surface);
  overflow: hidden;
}

.span3 {
  grid-column: span 3;
}

.span4 {
  grid-column: span 4;
}

.panel-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  flex: 0 0 auto;
}

.panel-head h3 {
  margin: 0;
  color: var(--sp-ink);
  font-size: 14px;
  font-weight: 650;
}

.panel-head span {
  color: var(--sp-faint);
  font-size: 11px;
}

.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  flex: 0 0 auto;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--sp-surface-soft);
  color: var(--sp-muted);
  font-size: 11px;
}

.chip strong {
  color: var(--sp-text);
  font-weight: 700;
}

.chip.warn {
  background: var(--sp-amber-soft);
  color: #956127;
}

.chip.warn strong {
  color: #7e5321;
}

.txn-row {
  display: flex;
  gap: 10px;
  flex: 0 0 auto;
}

.txn-block {
  flex: 1;
  min-width: 0;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--sp-surface-soft);
}

.txn-block span {
  display: block;
  color: var(--sp-muted);
  font-size: 11px;
}

.txn-block strong {
  display: block;
  margin-top: 3px;
  color: var(--sp-ink);
  font-size: 18px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.txn-block em {
  margin-left: 3px;
  color: var(--sp-faint);
  font-size: 10px;
  font-style: normal;
  font-weight: 500;
}

.mini-list,
.log-list,
.req-list {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow: hidden;
}

.mini-list li,
.log-list li,
.req-list li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 0;
  font-size: 11px;
}

.mini-name {
  overflow: hidden;
  flex: 1;
  color: var(--sp-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mini-value {
  color: var(--sp-faint);
  font-size: 11px;
}

.mini-empty {
  justify-content: center;
  color: var(--sp-faint);
}

.log-dot {
  width: 6px;
  height: 6px;
  flex: 0 0 6px;
  border-radius: 50%;
  background: var(--sp-primary);
}

.log-dot.fail {
  background: var(--sp-danger);
}

.log-main {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: baseline;
  gap: 6px;
}

.log-main strong {
  overflow: hidden;
  color: var(--sp-text);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.log-main small {
  color: var(--sp-faint);
  font-size: 10px;
}

.log-time,
.req-time {
  flex: 0 0 auto;
  color: var(--sp-faint);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.req-name {
  overflow: hidden;
  flex: 1;
  color: var(--sp-text);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.req-applicant {
  flex: 0 0 42px;
  overflow: hidden;
  color: var(--sp-muted);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.req-status {
  flex: 0 0 auto;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
}

.req-status.success {
  background: #eaf4ee;
  color: #2e6c54;
}

.req-status.danger {
  background: var(--sp-danger-soft);
  color: #a33d3d;
}

.req-status.warn {
  background: var(--sp-amber-soft);
  color: #966328;
}

.req-status.info {
  background: var(--sp-info-soft);
  color: #3f5c86;
}

.req-status.muted {
  background: #f1f5f2;
  color: #6d7a72;
}
</style>

<style>
/* 页面根节点是 .layout-main 的直接子元素，这里解除全局的 1560px 限宽，
   让大屏铺满内容区；全屏时再由 :fullscreen 覆盖为 100vw。 */
.layout-main > .data-screen {
  max-width: none;
}
</style>

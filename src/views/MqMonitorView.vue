<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { getMqOverview, sendMqDelay, sendMqDemo } from '../api/mq'

/**
 * 消息队列运行大屏。
 * 数据每 2 秒轮询一次 /api/v1/mq/overview，全部字段来自后端 MqMetrics + broker 队列信息。
 */
const REFRESH_MS = 2000

const overview = ref({
  enabled: true,
  connected: false,
  instanceId: '-',
  exchange: '-',
  broadcastExchange: '-',
  deadLetterQueue: '-',
  published: 0,
  consumed: 0,
  failed: 0,
  pending: 0,
  publishRate: 0,
  consumeRate: 0,
  avgLatencyMs: 0,
  topics: [],
  timeline: [],
  events: [],
  delay: {
    exchange: '-',
    readyQueue: '-',
    readyDepth: 0,
    readyConsumers: 0,
    scheduled: 0,
    executed: 0,
    waiting: 0,
    buckets: []
  }
})

const loading = ref(false)
const clock = ref('')
const autoRefresh = ref(true)
// 断流检测：连续失败次数 > 0 即视为数据断流，画面停留在最后一次成功拉到的快照上，
// 必须在界面上明示「已过期」，不能让大屏静默定格却看起来还像实时数据。
const failStreak = ref(0)
const lastSuccessAt = ref('')
const stale = computed(() => failStreak.value > 0)
const demoPending = ref(false)
const delayPending = ref(false)
let timer = null
let clockTimer = null
let firstLoaded = false

const kpis = computed(() => [
  { label: '累计投递', value: overview.value.published, tone: 'cyan', unit: '条' },
  { label: '累计消费', value: overview.value.consumed, tone: 'green', unit: '条' },
  { label: '失败 / 死信', value: overview.value.failed, tone: 'rose', unit: '条' },
  { label: '队列积压', value: overview.value.pending, tone: 'amber', unit: '条' },
  { label: '投递速率', value: overview.value.publishRate, tone: 'violet', unit: '条/秒' },
  { label: '平均消费耗时', value: overview.value.avgLatencyMs, tone: 'blue', unit: 'ms' }
])

const maxDepth = computed(() =>
  Math.max(...overview.value.topics.map((item) => item.depth), 1)
)

// ---------- 延迟队列 ----------
const delayBuckets = computed(() => overview.value.delay?.buckets || [])

const delayMax = computed(() =>
  Math.max(...delayBuckets.value.map((item) => item.depth), 1)
)

// ---------- 吞吐折线（纯 SVG，不引图表库） ----------
const CHART_W = 640
const CHART_H = 220
const CHART_PAD = 18

const chartMax = computed(() =>
  Math.max(...overview.value.timeline.map((p) => Math.max(p.publish, p.consume)), 5)
)

function pointsOf(key) {
  const data = overview.value.timeline
  if (!data.length) return ''
  const stepX = (CHART_W - CHART_PAD * 2) / Math.max(1, data.length - 1)
  return data
    .map((point, index) => {
      const x = CHART_PAD + index * stepX
      const ratio = Math.min(1, point[key] / chartMax.value)
      const y = CHART_H - CHART_PAD - ratio * (CHART_H - CHART_PAD * 2)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

const publishLine = computed(() => pointsOf('publish'))
const consumeLine = computed(() => pointsOf('consume'))
const publishArea = computed(() => {
  const line = publishLine.value
  if (!line) return ''
  return `${CHART_PAD},${CHART_H - CHART_PAD} ${line} ${CHART_W - CHART_PAD},${CHART_H - CHART_PAD}`
})

const axisLabels = computed(() => {
  const data = overview.value.timeline
  if (!data.length) return []
  const picks = [0, Math.floor(data.length / 3), Math.floor((data.length * 2) / 3), data.length - 1]
  return picks.map((index) => ({ index, label: data[index].time }))
})

const peakRate = computed(() =>
  Math.max(...overview.value.timeline.map((p) => p.publish), 0)
)

// ---------- 数据加载 ----------
async function load() {
  // 只有首次加载显示遮罩；2 秒一次的轮询静默刷新，避免遮罩反复闪烁（视觉上的「动画重播」）
  if (!firstLoaded) loading.value = true
  try {
    overview.value = await getMqOverview()
    failStreak.value = 0
    lastSuccessAt.value = new Date().toLocaleTimeString('zh-CN', { hour12: false })
  } catch (err) {
    // 大屏常驻，失败不弹窗打断展示；但必须累计失败次数并在画面上提示断流
    failStreak.value += 1
    console.warn(`消息队列状态获取失败（连续第 ${failStreak.value} 次）：`, err.message)
  } finally {
    firstLoaded = true
    loading.value = false
  }
}

function startTimer() {
  stopTimer()
  if (!autoRefresh.value) return
  timer = setInterval(load, REFRESH_MS)
}

function stopTimer() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

function toggleAuto() {
  autoRefresh.value = !autoRefresh.value
  startTimer()
}

async function fireDemo(count) {
  demoPending.value = true
  try {
    const res = await sendMqDemo(count)
    ElMessage.success(`已投递 ${res.acked} / ${res.requested} 条演示消息`)
    await load()
  } catch (err) {
    ElMessage.error(err.message || '演示消息发送失败')
  } finally {
    demoPending.value = false
  }
}

function statusText() {
  if (stale.value) return '数据断流'
  if (!overview.value.enabled) return '未启用'
  return overview.value.connected ? '连接正常' : '未连接'
}

/** 投递一个 N 秒后执行的演示任务，用来现场看「进桶 → 到期 → 执行」的全过程 */
async function fireDelay(seconds) {
  delayPending.value = true
  try {
    const res = await sendMqDelay(seconds)
    if (res.scheduled) {
      ElMessage.success(`已投递 ${res.seconds} 秒延迟任务，稍后在实时消息流里看 demo-delay`)
    } else {
      ElMessage.warning('投递失败：请检查 mq.enabled 与 RabbitMQ 连接')
    }
    await load()
  } catch (err) {
    ElMessage.error(err.message || '延迟任务投递失败')
  } finally {
    delayPending.value = false
  }
}

onMounted(() => {
  const tick = () => {
    const now = new Date()
    clock.value = now.toLocaleTimeString('zh-CN', { hour12: false })
  }
  tick()
  clockTimer = setInterval(tick, 1000)
  load()
  startTimer()
})

onBeforeUnmount(() => {
  stopTimer()
  if (clockTimer) clearInterval(clockTimer)
})
</script>

<template>
  <div class="mq-screen" v-loading="loading">
    <!-- 顶部标题栏 -->
    <header class="screen-head">
      <div class="head-left">
        <span class="brand-mark">MQ</span>
        <div>
          <h1>消息队列运行大屏</h1>
          <p>RabbitMQ · 聊天广播 / 审计日志异步落库 / 延迟任务 / 演示压测</p>
        </div>
      </div>
      <div class="head-right">
        <span class="status-dot" :class="{ ok: overview.connected && !stale }" />
        <span class="status-text">{{ statusText() }}</span>
        <span class="divider" />
        <span class="meta">实例 {{ overview.instanceId }}</span>
        <span class="meta">死信队列 {{ overview.deadLetterQueue }}</span>
        <span class="meta">最后更新 {{ lastSuccessAt || '—' }}</span>
        <span class="clock">{{ clock }}</span>
        <button class="ghost-btn" @click="toggleAuto">
          {{ autoRefresh ? '暂停刷新' : '自动刷新' }}
        </button>
      </div>
    </header>

    <div v-if="stale" class="screen-alert stale-alert">
      数据断流：已连续 {{ failStreak }} 次未取到后端数据，当前画面是 {{
        lastSuccessAt || '启动以来从未成功'
      }} 的快照，可能已过期，不代表实时状态。
      <button class="ghost-btn" @click="load()">立即重试</button>
    </div>

    <div v-if="!overview.enabled" class="screen-alert">
      消息队列当前处于关闭状态（mq.enabled=false），业务走同步链路，大屏无数据可展示。
    </div>

    <!-- KPI -->
    <section class="kpi-row">
      <div v-for="item in kpis" :key="item.label" class="kpi-card" :class="item.tone">
        <div class="kpi-label">{{ item.label }}</div>
        <div class="kpi-value">
          {{ item.value }}<span class="kpi-unit">{{ item.unit }}</span>
        </div>
      </div>
    </section>

    <!-- 延迟队列：时间桶 + 死信转投 -->
    <section class="panel-card delay-card">
      <div class="panel-title">
        <span>延迟队列 · 队列级 TTL 时间桶 + 死信转投</span>
        <div class="stream-actions">
          <span class="panel-tag">
            等待 {{ overview.delay.waiting }} · 就绪 {{ overview.delay.readyDepth }} · 已执行 {{ overview.delay.executed }}
          </span>
          <button class="ghost-btn" :disabled="delayPending" @click="fireDelay(10)">投递 10 秒任务</button>
          <button class="ghost-btn" :disabled="delayPending" @click="fireDelay(30)">投递 30 秒任务</button>
        </div>
      </div>
      <div class="delay-body">
        <div class="delay-buckets">
          <div v-for="bucket in delayBuckets" :key="bucket.queue" class="delay-bucket">
            <div class="bucket-num">{{ bucket.depth }}</div>
            <div class="bucket-bar">
              <span :style="{ height: `${Math.max(6, (bucket.depth / delayMax) * 100)}%` }" />
            </div>
            <div class="bucket-ttl">{{ bucket.name }}</div>
          </div>
          <div v-if="!delayBuckets.length" class="empty">暂无时间桶</div>
        </div>
        <div class="delay-meta">
          <div class="meta-row">
            <span>转向交换机</span>
            <b>{{ overview.delay.exchange }}</b>
          </div>
          <div class="meta-row">
            <span>就绪队列</span>
            <b>{{ overview.delay.readyQueue }} · 消费者 {{ overview.delay.readyConsumers }}</b>
          </div>
          <div class="meta-row">
            <span>累计入桶 / 到期执行</span>
            <b>{{ overview.delay.scheduled }} / {{ overview.delay.executed }}</b>
          </div>
          <p class="delay-note">
            任务按剩余时间进对应 TTL 桶，到点由 broker 自动死信到就绪队列执行；全程不扫表、不轮询。
            柱子高度＝该桶里还排着的任务数。
          </p>
        </div>
      </div>
    </section>

    <!-- 主体三列 -->
    <section class="screen-grid">
      <!-- 拓扑 -->
      <div class="panel-card">
        <div class="panel-title">
          <span>消息链路拓扑</span>
          <span class="panel-tag">{{ overview.topics.length }} 个主题</span>
        </div>
        <div class="topology">
          <div v-for="topic in overview.topics" :key="topic.topic" class="topo-item">
            <div class="topo-head">
              <span class="topo-name">{{ topic.label }}</span>
              <span class="topo-mode">{{ topic.mode }}</span>
            </div>
            <div class="topo-flow">
              <div class="node exchange">
                <span class="node-tag">EXCHANGE</span>
                <span class="node-text">{{ topic.exchange }}</span>
              </div>
              <div class="arrow">
                <span class="arrow-key">{{ topic.routingKey }}</span>
              </div>
              <div class="node queue">
                <span class="node-tag">QUEUE</span>
                <span class="node-text">{{ topic.queue }}</span>
                <span class="node-sub">积压 {{ topic.depth }} · 消费者 {{ topic.consumers }}</span>
              </div>
            </div>
          </div>
          <div v-if="!overview.topics.length" class="empty">暂无主题</div>
        </div>
      </div>

      <!-- 吞吐曲线 -->
      <div class="panel-card wide">
        <div class="panel-title">
          <span>近 {{ overview.timeline.length }} 秒吞吐</span>
          <span class="legend">
            <i class="dot cyan" />投递
            <i class="dot green" />消费
            <i class="peak">峰值 {{ peakRate }} 条/秒</i>
          </span>
        </div>
        <svg class="chart" :viewBox="`0 0 ${CHART_W} ${CHART_H}`" preserveAspectRatio="none">
          <defs>
            <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.35" />
              <stop offset="100%" stop-color="#22d3ee" stop-opacity="0" />
            </linearGradient>
          </defs>
          <line
            v-for="row in 4"
            :key="row"
            :x1="CHART_PAD"
            :x2="CHART_W - CHART_PAD"
            :y1="CHART_PAD + ((CHART_H - CHART_PAD * 2) / 3) * (row - 1)"
            :y2="CHART_PAD + ((CHART_H - CHART_PAD * 2) / 3) * (row - 1)"
            class="grid-line"
          />
          <polygon v-if="publishArea" :points="publishArea" fill="url(#areaFill)" />
          <polyline v-if="publishLine" :points="publishLine" class="line publish" />
          <polyline v-if="consumeLine" :points="consumeLine" class="line consume" />
        </svg>
        <div class="axis">
          <span v-for="item in axisLabels" :key="item.index">{{ item.label }}</span>
        </div>
      </div>

      <!-- 队列积压 -->
      <div class="panel-card">
        <div class="panel-title">
          <span>队列积压</span>
          <span class="panel-tag">总 {{ overview.pending }} 条</span>
        </div>
        <div class="depth-list">
          <div v-for="topic in overview.topics" :key="topic.topic" class="depth-item">
            <div class="depth-head">
              <span>{{ topic.label }}</span>
              <span class="depth-num">{{ topic.depth }}</span>
            </div>
            <div class="depth-track">
              <span
                class="depth-fill"
                :style="{ width: `${Math.max(2, (topic.depth / maxDepth) * 100)}%` }"
              />
            </div>
            <div class="depth-foot">
              <span>消费者 {{ topic.consumers }}</span>
              <span>消费 {{ topic.consumed }} · 平均 {{ topic.avgLatencyMs }}ms</span>
            </div>
          </div>
          <div v-if="!overview.topics.length" class="empty">暂无队列</div>
        </div>
      </div>
    </section>

    <!-- 实时消息流 -->
    <section class="panel-card stream-card">
      <div class="panel-title">
        <span>实时消息流</span>
        <div class="stream-actions">
          <button class="ghost-btn" :disabled="demoPending" @click="fireDemo(100)">发送 100 条</button>
          <button class="ghost-btn" :disabled="demoPending" @click="fireDemo(500)">发送 500 条</button>
        </div>
      </div>
      <div class="stream-body">
        <div class="stream-row head">
          <span>时间</span>
          <span>主题</span>
          <span>类型</span>
          <span>状态</span>
          <span>耗时</span>
          <span>说明</span>
        </div>
        <div v-for="(event, index) in overview.events" :key="`${event.time}-${index}`" class="stream-row">
          <span class="mono">{{ event.time }}</span>
          <span>{{ event.topic }}</span>
          <span class="mono">{{ event.type || '-' }}</span>
          <span class="badge" :class="event.status.toLowerCase()">{{ event.status }}</span>
          <span class="mono">{{ event.latencyMs ? event.latencyMs + 'ms' : '-' }}</span>
          <span class="detail">{{ event.detail }}</span>
        </div>
        <div v-if="!overview.events.length" class="empty">还没有消息流过，点右上角发送几条试试</div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.mq-screen {
  --bg: #070b18;
  --panel: rgba(18, 26, 48, 0.92);
  --line: rgba(80, 120, 200, 0.22);
  --cyan: #22d3ee;
  --green: #34d399;
  --rose: #fb7185;
  --amber: #fbbf24;
  --violet: #a78bfa;
  --blue: #60a5fa;
  background:
    radial-gradient(900px 420px at 15% 0%, rgba(34, 211, 238, 0.14), transparent 60%),
    radial-gradient(900px 420px at 85% 10%, rgba(167, 139, 250, 0.16), transparent 60%),
    var(--bg);
  border-radius: 14px;
  padding: 20px 22px 24px;
  color: #dbe6ff;
  min-height: 640px;
}

.screen-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--line);
  padding-bottom: 14px;
  margin-bottom: 16px;
}

.head-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-mark {
  width: 42px;
  height: 42px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  font-weight: 700;
  letter-spacing: 0.5px;
  color: #051018;
  background: linear-gradient(135deg, var(--cyan), var(--violet));
  box-shadow: 0 0 18px rgba(34, 211, 238, 0.35);
}

.head-left h1 {
  margin: 0;
  font-size: 19px;
  letter-spacing: 1px;
  color: #eaf2ff;
}

.head-left p {
  margin: 4px 0 0;
  font-size: 12px;
  color: rgba(190, 208, 245, 0.62);
}

.head-right {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: rgba(190, 208, 245, 0.7);
  flex-wrap: wrap;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--rose);
  box-shadow: 0 0 8px var(--rose);
}

.status-dot.ok {
  background: var(--green);
  box-shadow: 0 0 10px var(--green);
  animation: breathe 1.8s ease-in-out infinite;
}

@keyframes breathe {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

.divider {
  width: 1px;
  height: 14px;
  background: var(--line);
}

.clock {
  font-family: 'Consolas', 'Menlo', monospace;
  color: var(--cyan);
  font-size: 14px;
  letter-spacing: 1px;
}

.ghost-btn {
  border: 1px solid rgba(96, 165, 250, 0.45);
  background: rgba(59, 130, 246, 0.12);
  color: #cfe1ff;
  font-size: 12px;
  padding: 5px 12px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s;
}

.ghost-btn:hover:not(:disabled) {
  background: rgba(59, 130, 246, 0.26);
  border-color: var(--cyan);
}

.ghost-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.screen-alert {
  margin-bottom: 14px;
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 13px;
  color: #ffe0b2;
  background: rgba(251, 191, 36, 0.12);
  border: 1px solid rgba(251, 191, 36, 0.35);
}

/* 断流提示：红色高对比，一眼能看出画面已经不是实时数据 */
.stale-alert {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  color: #ffd5db;
  background: rgba(251, 113, 133, 0.16);
  border-color: rgba(251, 113, 133, 0.55);
}

.head-right .meta {
  color: rgba(190, 208, 245, 0.62);
}

.kpi-row {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}

.kpi-card {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 12px 14px;
  position: relative;
  overflow: hidden;
}

.kpi-card::after {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
  background: currentColor;
}

.kpi-label {
  font-size: 12px;
  color: rgba(190, 208, 245, 0.62);
}

.kpi-value {
  margin-top: 6px;
  font-size: 24px;
  font-weight: 700;
  font-family: 'Consolas', 'Menlo', monospace;
  color: #f2f7ff;
}

.kpi-unit {
  margin-left: 4px;
  font-size: 11px;
  font-weight: 400;
  color: rgba(190, 208, 245, 0.5);
}

.kpi-card.cyan { color: var(--cyan); }
.kpi-card.green { color: var(--green); }
.kpi-card.rose { color: var(--rose); }
.kpi-card.amber { color: var(--amber); }
.kpi-card.violet { color: var(--violet); }
.kpi-card.blue { color: var(--blue); }

.screen-grid {
  display: grid;
  grid-template-columns: 1.15fr 1.35fr 1fr;
  gap: 12px;
  margin-bottom: 14px;
}

.panel-card {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 12px 14px 14px;
  min-width: 0;
}

.panel-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  color: #d7e5ff;
  margin-bottom: 10px;
}

.panel-tag {
  font-size: 11px;
  color: rgba(190, 208, 245, 0.55);
}

.legend {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: rgba(190, 208, 245, 0.6);
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
  margin-right: 2px;
}

.dot.cyan { background: var(--cyan); }
.dot.green { background: var(--green); }
.peak { color: rgba(190, 208, 245, 0.45); }

.topology {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.topo-head {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  margin-bottom: 6px;
}

.topo-name { color: #e7f0ff; }
.topo-mode { color: rgba(34, 211, 238, 0.85); font-size: 11px; }

.topo-flow {
  display: flex;
  align-items: center;
  gap: 8px;
}

.node {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 7px 9px;
  background: rgba(10, 18, 36, 0.85);
}

.node-tag {
  display: block;
  font-size: 10px;
  letter-spacing: 1px;
  color: rgba(148, 176, 230, 0.65);
}

.node-text {
  display: block;
  font-size: 11px;
  font-family: 'Consolas', 'Menlo', monospace;
  color: #cfe0ff;
  word-break: break-all;
  margin-top: 2px;
}

.node-sub {
  display: block;
  font-size: 10px;
  color: rgba(52, 211, 153, 0.85);
  margin-top: 4px;
}

.node.queue { border-color: rgba(52, 211, 153, 0.35); }

.arrow {
  flex: 0 0 26px;
  height: 1px;
  background: linear-gradient(90deg, rgba(34, 211, 238, 0.2), var(--cyan));
  position: relative;
}

.arrow::after {
  content: '';
  position: absolute;
  right: -1px;
  top: -3px;
  border-left: 6px solid var(--cyan);
  border-top: 3px solid transparent;
  border-bottom: 3px solid transparent;
}

.arrow-key {
  position: absolute;
  top: -16px;
  left: 0;
  font-size: 9px;
  color: rgba(34, 211, 238, 0.7);
  white-space: nowrap;
}

.chart {
  width: 100%;
  height: 220px;
  display: block;
}

.grid-line {
  stroke: rgba(80, 120, 200, 0.16);
  stroke-width: 1;
}

.line {
  fill: none;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.line.publish { stroke: var(--cyan); filter: drop-shadow(0 0 6px rgba(34, 211, 238, 0.55)); }
.line.consume { stroke: var(--green); stroke-dasharray: 4 3; }

.axis {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: rgba(190, 208, 245, 0.45);
  font-family: 'Consolas', 'Menlo', monospace;
  margin-top: 4px;
}

.depth-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.depth-head {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: #dbe7ff;
  margin-bottom: 6px;
}

.depth-num {
  font-family: 'Consolas', 'Menlo', monospace;
  color: var(--amber);
}

.depth-track {
  height: 8px;
  border-radius: 5px;
  background: rgba(96, 165, 250, 0.12);
  overflow: hidden;
}

.depth-fill {
  display: block;
  height: 100%;
  border-radius: 5px;
  background: linear-gradient(90deg, rgba(34, 211, 238, 0.6), var(--violet));
  transition: width 0.5s ease;
}

.depth-foot {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: rgba(190, 208, 245, 0.55);
  margin-top: 5px;
}

.stream-card { padding-bottom: 8px; }

.stream-actions { display: flex; gap: 8px; }

.stream-body {
  max-height: 260px;
  overflow-y: auto;
}

.stream-row {
  display: grid;
  grid-template-columns: 78px 1.1fr 1.4fr 92px 66px 1.6fr;
  gap: 10px;
  font-size: 12px;
  padding: 7px 6px;
  border-bottom: 1px dashed rgba(80, 120, 200, 0.16);
  color: rgba(215, 229, 255, 0.88);
  align-items: center;
}

.stream-row.head {
  position: sticky;
  top: 0;
  background: rgba(10, 18, 36, 0.96);
  color: rgba(148, 176, 230, 0.6);
  font-size: 11px;
  letter-spacing: 0.5px;
  border-bottom: 1px solid var(--line);
}

.mono { font-family: 'Consolas', 'Menlo', monospace; }

.badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10px;
  text-align: center;
  border: 1px solid transparent;
}

.badge.published { color: var(--cyan); border-color: rgba(34, 211, 238, 0.45); background: rgba(34, 211, 238, 0.1); }
.badge.consumed { color: var(--green); border-color: rgba(52, 211, 153, 0.45); background: rgba(52, 211, 153, 0.1); }
.badge.failed,
.badge.rejected { color: var(--rose); border-color: rgba(251, 113, 133, 0.45); background: rgba(251, 113, 133, 0.1); }

.detail {
  color: rgba(190, 208, 245, 0.6);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.empty {
  padding: 18px 4px;
  font-size: 12px;
  color: rgba(190, 208, 245, 0.45);
  text-align: center;
}

/* ---------- 延迟队列 ---------- */
.delay-card {
  margin-bottom: 14px;
}

.delay-body {
  display: grid;
  grid-template-columns: 1fr 320px;
  gap: 18px;
  align-items: stretch;
}

.delay-buckets {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 4px 0;
}

.delay-bucket {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.bucket-num {
  font-family: 'Consolas', 'Menlo', monospace;
  font-size: 13px;
  color: var(--amber);
}

.bucket-bar {
  width: 100%;
  height: 92px;
  border-radius: 6px;
  background: rgba(96, 165, 250, 0.1);
  border: 1px solid rgba(80, 120, 200, 0.18);
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}

.bucket-bar span {
  display: block;
  width: 100%;
  border-radius: 4px 4px 0 0;
  background: linear-gradient(180deg, var(--cyan), rgba(167, 139, 250, 0.75));
  transition: height 0.5s ease;
}

.bucket-ttl {
  font-size: 11px;
  color: rgba(190, 208, 245, 0.62);
  white-space: nowrap;
}

.delay-meta {
  border-left: 1px dashed rgba(80, 120, 200, 0.25);
  padding-left: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.meta-row {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  font-size: 11px;
  color: rgba(190, 208, 245, 0.6);
}

.meta-row b {
  font-family: 'Consolas', 'Menlo', monospace;
  font-weight: 500;
  color: #cfe0ff;
  text-align: right;
  word-break: break-all;
}

.delay-note {
  margin: 4px 0 0;
  font-size: 11px;
  line-height: 1.6;
  color: rgba(148, 176, 230, 0.55);
}

@media (max-width: 1280px) {
  .kpi-row { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .screen-grid { grid-template-columns: 1fr; }
  .delay-body { grid-template-columns: 1fr; }
  .delay-meta { border-left: none; padding-left: 0; }
}
</style>
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Aim, Refresh } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { getItemMatches, submitMatchFeedback } from '../../api/lostMatch'
import LostMatchCard from './LostMatchCard.vue'
import LostMatchConfirmDialog from './LostMatchConfirmDialog.vue'

/**
 * 「相似物品」区域。
 *
 * 状态机：LOADING → (PENDING 轮询) → READY / NO_MATCH / FAILED
 * 匹配是发布后异步生成的，所以 PENDING 时每 5 秒补拉一次，最多 3 次；
 * 任何失败都降级成 FAILED 文案，不阻断物品详情和评论。
 */
const props = defineProps({
  itemId: { type: [String, Number], required: true },
  sourceMine: { type: Boolean, default: false },
  // 后端 /matches 现已返回 matchingStatus（PENDING/READY/FAILED）；
  // publishedAt 只作为老版本后端的兜底，用来推断「刚发布、还在算向量」
  publishedAt: { type: String, default: '' }
})

const emit = defineEmits(['open', 'count-change'])

const status = ref('LOADING')
const matches = ref([])
const refreshing = ref(false)
const dialogVisible = ref(false)
const dialogAction = ref('CONFIRMED')
const activeMatch = ref(null)
const feedbackLoading = ref(false)

let pollTimer = null
let pollCount = 0
let destroyFlag = false

// 匹配结果按 itemId 缓存 60 秒：来回进出详情页不重复打接口
const CACHE_TTL = 60 * 1000
const cache = new Map()

// 已排除的候选保留展示（置灰），便于回看历史；不再出现在消息提醒里
const visibleMatches = computed(() => matches.value)

const highCount = computed(
  () => matches.value.filter((row) => row.confidenceLevel === 'HIGH').length
)

const summaryText = computed(() => {
  if (status.value === 'READY') return `发现 ${matches.value.length} 条相似物品，请人工确认`
  return ''
})

const stateText = computed(() => {
  if (status.value === 'LOADING') return '正在查找相似物品，通常需要几秒钟'
  if (status.value === 'PENDING') return '正在查找相似物品，通常需要几秒钟'
  if (status.value === 'NO_MATCH') return '暂未发现相似物品，后续仍可刷新查看'
  if (status.value === 'FAILED') return '图片匹配暂时不可用，不影响物品浏览'
  return summaryText.value
})

// 发布时间在 120 秒内、且暂时没有候选 → 认为模型还在跑，走 PENDING 轮询
function isFreshlyPublished() {
  if (!props.publishedAt) return false
  const raw = String(props.publishedAt)
  // 兼容 2026-12-08T19:55:37 与 2026-12-08 19:55:37 两种写法
  let ts = new Date(raw).getTime()
  if (Number.isNaN(ts)) ts = new Date(raw.replace(/-/g, '/')).getTime()
  if (Number.isNaN(ts)) return false
  return Date.now() - ts < 120 * 1000
}

function clearPoll() {
  if (pollTimer) {
    clearTimeout(pollTimer)
    pollTimer = null
  }
}

async function fetchMatches({ manual = false } = {}) {
  if (manual) refreshing.value = true
  else status.value = status.value === 'READY' ? status.value : 'LOADING'

  try {
    const data = await getItemMatches(props.itemId)
    if (destroyFlag) return

    matches.value = data.matches || []
    status.value = data.matchingStatus || (matches.value.length ? 'READY' : (isFreshlyPublished() ? 'PENDING' : 'NO_MATCH'))
    emit('count-change', matches.value.length)

    cache.set(String(props.itemId), { ts: Date.now(), matches: matches.value, status: status.value })

    /*
     * 手动刷新时给出明确反馈：
     * - READY：数量大于 0 才可能进入这里；
     * - NO_MATCH：匹配已完成，但没有达到分类推荐阈值的候选；
     * - PENDING：模型还在生成向量。
     */
    if (manual) {
      if (status.value === 'READY') {
        ElMessage.success(`刷新完成，找到 ${matches.value.length} 条相似物品`)
      } else if (status.value === 'NO_MATCH') {
        ElMessage.info('刷新完成，暂未发现达到相似度阈值的物品')
      } else if (status.value === 'PENDING') {
        ElMessage.info('模型仍在匹配，请稍候')
      }
    }

    // 还在生成向量：5 秒后补拉，最多 3 次
    if (status.value === 'PENDING' && pollCount < 3) {
      pollCount += 1
      clearPoll()
      pollTimer = setTimeout(() => fetchMatches(), 5000)
    }
  } catch (error) {
    if (destroyFlag) return
    status.value = 'FAILED'
    emit('count-change', 0)
    if (manual) ElMessage.warning('匹配服务暂时不可用，请稍后再试')
  } finally {
    refreshing.value = false
  }
}

function refresh() {
  pollCount = 0
  cache.delete(String(props.itemId))
  // 空状态下手动刷新先切回骨架屏，避免接口返回很快时看起来“点击没反应”
  if (!matches.value.length || status.value === 'FAILED') {
    status.value = 'LOADING'
  }
  fetchMatches({ manual: true })
}

function openCandidate(match) {
  emit('open', match)
}

function askFeedback(action, match) {
  activeMatch.value = match
  dialogAction.value = action
  dialogVisible.value = true
}

async function doFeedback(action) {
  const match = activeMatch.value
  if (!match) return
  const previous = match.matchStatus
  feedbackLoading.value = true
  // 本地先更新，接口返回后再校准
  match.matchStatus = action === 'CONFIRMED' ? 'CONFIRMED' : 'REJECTED'
  try {
    const updated = await submitMatchFeedback(match.matchId, action)
    if (updated && updated.matchStatus) match.matchStatus = updated.matchStatus
    ElMessage.success(action === 'CONFIRMED' ? '已记录：这条候选是你的物品' : '已排除这条候选')
    dialogVisible.value = false
  } catch (error) {
    match.matchStatus = previous
    ElMessage.error('反馈提交失败，请稍后重试')
  } finally {
    feedbackLoading.value = false
  }
}

function restoreFromCache() {
  const hit = cache.get(String(props.itemId))
  if (!hit || Date.now() - hit.ts > CACHE_TTL) return false
  // 刚发布的物品结果可能是「还没跑完」的空结果，不吃缓存，强制重新拉一次
  if (hit.status === 'NO_MATCH' && isFreshlyPublished()) return false
  matches.value = hit.matches
  status.value = hit.status
  emit('count-change', matches.value.length)
  return true
}

onMounted(() => {
  if (!restoreFromCache()) fetchMatches()
})

watch(
  () => props.itemId,
  () => {
    clearPoll()
    pollCount = 0
    matches.value = []
    status.value = 'LOADING'
    if (!restoreFromCache()) fetchMatches()
  }
)

onBeforeUnmount(() => {
  destroyFlag = true
  clearPoll()
})
</script>

<template>
  <section class="match-section panel">
    <div class="match-section-head">
      <div class="match-section-title">
        <h2 class="panel-title">
          <el-icon><Aim /></el-icon>
          相似物品
        </h2>
        <span v-if="status === 'READY'" class="match-count">{{ matches.length }} 条</span>
        <el-button
          class="match-refresh"
          link
          type="primary"
          :icon="Refresh"
          :loading="refreshing"
          @click="refresh"
        >
          刷新
        </el-button>
      </div>
      <p class="match-hint">根据图片相似度推荐，请人工确认后联系拾得者。</p>
    </div>

    <!-- 加载 / 生成中：骨架屏，不留白 -->
    <div v-if="status === 'LOADING' || status === 'PENDING'" class="match-skeletons">
      <div v-for="n in 3" :key="n" class="match-skeleton">
        <div class="skeleton-thumb" />
        <div class="skeleton-line w70" />
        <div class="skeleton-line w45" />
        <div class="skeleton-line w90" />
      </div>
      <p class="match-state-note">{{ stateText }}</p>
    </div>

    <!-- 有候选 -->
    <div v-else-if="status === 'READY' && visibleMatches.length" class="match-grid">
      <LostMatchCard
        v-for="match in visibleMatches"
        :key="match.matchId"
        :match="match"
        @open="openCandidate"
        @feedback="askFeedback"
      />
    </div>

    <!-- 空状态 -->
    <div v-else-if="status === 'NO_MATCH'" class="match-state">
      <p>{{ stateText }}</p>
      <el-button size="small" plain :icon="Refresh" @click="refresh">再查一次</el-button>
    </div>

    <!-- 服务异常：只影响这一块 -->
    <div v-else class="match-state is-error">
      <p>{{ stateText }}</p>
      <el-button size="small" plain :icon="Refresh" @click="refresh">重试匹配</el-button>
    </div>

    <p v-if="status === 'READY' && highCount" class="match-foot-note">
      高相似候选已同步到右上角消息中心，可在那里统一查看。
    </p>

    <LostMatchConfirmDialog
      v-model="dialogVisible"
      :action="dialogAction"
      :candidate-title="activeMatch?.candidateTitle || ''"
      :loading="feedbackLoading"
      @confirm="doFeedback"
    />
  </section>
</template>

<style scoped>
.match-section {
  margin-top: 20px;
  padding: 22px 24px 20px;
}

.match-section-head {
  display: grid;
  gap: 4px;
  margin-bottom: 16px;
}

.match-section-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.match-section-title .panel-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--sp-ink);
  font-size: 16px;
}

.match-count {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--sp-surface-tint);
  color: var(--sp-primary-strong);
  font-size: 11px;
  font-weight: 620;
}

.match-refresh {
  margin-left: auto;
  font-size: 12px;
}

.match-hint {
  margin: 0;
  color: var(--sp-muted);
  font-size: 12px;
}

.match-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 16px;
}

.match-skeletons {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 16px;
}

.match-skeleton {
  display: grid;
  gap: 9px;
  padding-bottom: 14px;
  overflow: hidden;
  border: 1px solid var(--sp-border);
  border-radius: 8px;
}

.match-state-note {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--sp-muted);
  font-size: 12px;
  text-align: center;
}

.skeleton-thumb {
  height: 118px;
  background: linear-gradient(90deg, #f1f4f1 25%, #e8ede9 37%, #f1f4f1 63%);
  background-size: 400% 100%;
  animation: shimmer 1.4s ease infinite;
}

.skeleton-line {
  height: 10px;
  margin: 0 13px;
  border-radius: 4px;
  background: #eef2ef;
}

.skeleton-line.w70 { width: 70%; }
.skeleton-line.w45 { width: 45%; }
.skeleton-line.w90 { width: 90%; }

@keyframes shimmer {
  0% { background-position: 100% 50%; }
  100% { background-position: 0 50%; }
}

.match-state {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 28px 12px;
  border: 1px dashed var(--sp-border);
  border-radius: 8px;
  color: var(--sp-muted);
  font-size: 13px;
  text-align: center;
}

.match-state p {
  margin: 0;
}

.match-state.is-error {
  border-color: #e6dcd6;
  background: #fbf8f6;
}

.match-foot-note {
  margin: 14px 0 0;
  color: var(--sp-muted);
  font-size: 11px;
}

@media (max-width: 900px) {
  .match-grid,
  .match-skeletons {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
}

@media (max-width: 600px) {
  .match-grid,
  .match-skeletons {
    grid-template-columns: 1fr;
  }
}
</style>

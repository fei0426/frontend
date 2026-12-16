<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus/es/components/message/index'
import { getLostItem } from '../../api/lostfound'
import { getMatch, submitMatchFeedback } from '../../api/lostMatch'
import LostMatchConfirmDialog from './LostMatchConfirmDialog.vue'

/**
 * 从消息中心跳进来时的上下文确认条。
 * 只有 sourceItemId 的发布者才看得到；确认只记录匹配判断，不改物品状态。
 */
const props = defineProps({
  matchId: { type: [String, Number], required: true },
  sourceItemId: { type: [String, Number], required: true }
})

const emit = defineEmits(['resolved', 'open-candidate'])
const router = useRouter()

const visible = ref(false)
const match = ref(null)
const sourceItem = ref(null)
const resolvedAction = ref('')
const dialogVisible = ref(false)
const submitting = ref(false)

const percent = computed(() =>
  match.value ? Math.min(100, Math.round(match.value.similarity * 100)) : 0
)

async function load() {
  try {
    const [matchDetail, source] = await Promise.all([
      getMatch(props.matchId),
      getLostItem(props.sourceItemId)
    ])
    match.value = matchDetail
    sourceItem.value = source
    // 非发布者、已排除的不显示确认条
    visible.value = Boolean(source?.mine) && matchDetail.matchStatus !== 'REJECTED'
    if (matchDetail.matchStatus === 'CONFIRMED') resolvedAction.value = 'CONFIRMED'
  } catch (error) {
    visible.value = false
  }
}

function backToSource() {
  router.push(`/lostfound/${props.sourceItemId}`)
}

function openCandidate() {
  emit('open-candidate', match.value)
}

async function submit(action) {
  submitting.value = true
  try {
    await submitMatchFeedback(props.matchId, action)
    resolvedAction.value = action
    dialogVisible.value = false
    if (action === 'REJECTED') visible.value = false
    ElMessage.success(action === 'CONFIRMED' ? '已记录：这条候选是你的物品' : '已排除这条候选')
    emit('resolved', action)
  } catch (error) {
    ElMessage.error('反馈提交失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}

onMounted(load)
</script>

<template>
  <div v-if="visible" class="context-bar">
    <div class="context-copy">
      <p class="context-title">
        这条{{ match?.candidateTitle ? '『' + match.candidateTitle + '』' : '招领' }}信息可能与你的失物
        <strong>“{{ sourceItem?.title || '你的物品' }}”</strong> 相似
      </p>
      <p class="context-meta">图片相似度 {{ percent }}% · 请人工确认是否为自己的物品</p>
    </div>

    <div class="context-actions">
      <template v-if="!resolvedAction">
        <el-button size="small" text @click="backToSource">查看我的失物</el-button>
        <el-button size="small" :loading="submitting" @click="submit('REJECTED')">不是</el-button>
        <el-button size="small" type="primary" @click="dialogVisible = true">这是我的物品</el-button>
      </template>
      <template v-else>
        <span class="context-done">已确认是你的物品，可查看拾得者联系方式</span>
        <el-button size="small" type="primary" plain @click="openCandidate">查看候选物品</el-button>
      </template>
    </div>

    <LostMatchConfirmDialog
      v-model="dialogVisible"
      action="CONFIRMED"
      :candidate-title="match?.candidateTitle || ''"
      :loading="submitting"
      @confirm="submit('CONFIRMED')"
    />
  </div>
</template>

<style scoped>
.context-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
  padding: 14px 18px;
  border: 1px solid #cfe0d8;
  border-radius: 10px;
  background: #f2f8f4;
}

.context-copy {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.context-title {
  margin: 0;
  color: var(--sp-ink);
  font-size: 13px;
  line-height: 1.6;
}

.context-title strong {
  color: var(--sp-primary-strong);
  font-weight: 650;
}

.context-meta {
  margin: 0;
  color: var(--sp-muted);
  font-size: 12px;
}

.context-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
}

.context-done {
  color: var(--sp-primary-strong);
  font-size: 12px;
}

@media (max-width: 900px) {
  .context-bar {
    flex-direction: column;
    align-items: flex-start;
  }

  .context-actions {
    width: 100%;
    flex-wrap: wrap;
  }
}
</style>

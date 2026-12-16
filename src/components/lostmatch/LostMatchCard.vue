<script setup>
import { computed } from 'vue'
import LostMatchBadge from './LostMatchBadge.vue'

/**
 * 单张相似物品候选卡。
 * 整卡可点击（进入候选详情），但内部按钮独立响应，避免误触。
 * 相似度只用文字 + 细进度条表达，不写「准确率」。
 */
const props = defineProps({
  match: { type: Object, required: true }
})

const emit = defineEmits(['open', 'feedback'])

const percent = computed(() => Math.min(100, Math.max(0, Math.round(props.match.similarity * 100))))
const rejected = computed(() => props.match.matchStatus === 'REJECTED')
const confirmed = computed(() => props.match.matchStatus === 'CONFIRMED')
const canFeedback = computed(
  () => props.match.canFeedback && props.match.matchStatus === 'NEW'
)

function open() {
  if (rejected.value) return
  emit('open', props.match)
}

function onKeydown(event) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    open()
  }
}
</script>

<template>
  <article
    class="match-card"
    :class="{ 'is-rejected': rejected }"
    :tabindex="rejected ? -1 : 0"
    role="button"
    :aria-label="`查看候选物品 ${match.candidateTitle}`"
    @click="open"
    @keydown="onKeydown"
  >
    <div class="match-thumb">
      <img
        v-if="match.candidateImageUrl"
        :src="match.candidateImageUrl"
        :alt="match.candidateTitle"
        loading="lazy"
        decoding="async"
      />
      <span v-else class="match-thumb-empty">暂无图片</span>
      <LostMatchBadge class="match-thumb-badge" :value="match.confidenceLevel" />
    </div>

    <div class="match-body">
      <h3 class="match-title">{{ match.candidateTitle }}</h3>
      <p class="match-meta">
        <span v-if="match.categoryName || match.categoryCode">
          {{ match.categoryName || '分类 ' + match.categoryCode }}
        </span>
        <span v-if="match.place">{{ match.place }}</span>
        <span v-if="match.happenDate">{{ match.happenDate }}</span>
      </p>

      <div class="match-similarity">
        <div class="match-similarity-head">
          <span>图片相似度</span>
          <strong>{{ percent }}%</strong>
        </div>
        <div class="match-bar" :aria-label="`图片相似度 ${percent}%`">
          <span class="match-bar-fill" :style="{ width: percent + '%' }" />
        </div>
      </div>

      <div class="match-foot">
        <LostMatchBadge kind="status" :value="match.matchStatus" />
        <div class="match-actions">
          <template v-if="canFeedback">
            <el-button size="small" text @click.stop="emit('feedback', 'REJECTED', match)">
              不是
            </el-button>
            <el-button
              size="small"
              type="primary"
              plain
              @click.stop="emit('feedback', 'CONFIRMED', match)"
            >
              这是我的
            </el-button>
          </template>
          <el-button
            v-else-if="confirmed"
            size="small"
            text
            @click.stop="emit('open', match)"
          >
            查看联系信息
          </el-button>
          <el-button v-else size="small" text @click.stop="emit('open', match)">
            查看详情
          </el-button>
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped>
.match-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--sp-border);
  border-radius: 8px;
  background: var(--sp-surface);
  cursor: pointer;
  transition:
    border-color 160ms ease,
    box-shadow 160ms ease,
    transform 160ms ease;
}

.match-card:hover,
.match-card:focus-visible {
  border-color: var(--sp-primary);
  box-shadow: 0 6px 18px rgba(23, 84, 70, 0.08);
  outline: none;
  transform: translateY(-1px);
}

.match-card.is-rejected {
  opacity: 0.55;
  cursor: default;
}

.match-thumb {
  position: relative;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  background: var(--sp-sage);
}

.match-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.match-thumb-empty {
  display: grid;
  height: 100%;
  place-items: center;
  color: var(--sp-muted);
  font-size: 12px;
}

.match-thumb-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  background: rgba(255, 255, 255, 0.92);
}

.match-body {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  padding: 12px 13px 11px;
}

.match-title {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: var(--sp-ink);
  font-size: 14px;
  font-weight: 620;
  line-height: 1.45;
}

.match-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 0;
  color: var(--sp-muted);
  font-size: 12px;
  line-height: 1.5;
}

.match-similarity {
  display: grid;
  gap: 5px;
  margin-top: 2px;
}

.match-similarity-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--sp-muted);
  font-size: 11px;
}

.match-similarity-head strong {
  color: var(--sp-primary-strong);
  font-size: 12px;
  font-weight: 650;
}

.match-bar {
  height: 4px;
  overflow: hidden;
  border-radius: 999px;
  background: #e8ede9;
}

.match-bar-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--sp-primary);
}

.match-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid #eef2ef;
}

.match-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
</style>

<script setup>
import { computed } from 'vue'

/** 横向条形排行（CSS 实现），用于事项分布 / 热门文档 / 物品分类等榜单。 */
const props = defineProps({
  data: { type: Array, default: () => [] },
  unit: { type: String, default: '' },
  tone: { type: String, default: 'primary' }
})

const max = computed(() => {
  const peak = Math.max(0, ...props.data.map((item) => Number(item.value) || 0))
  return peak || 1
})

const total = computed(() =>
  props.data.reduce((sum, item) => sum + (Number(item.value) || 0), 0)
)
</script>

<template>
  <div class="bar-rank">
    <div v-for="(item, index) in data" :key="item.name" class="bar-row">
      <span class="bar-index" :class="{ top: index < 3 }">{{ index + 1 }}</span>
      <div class="bar-body">
        <div class="bar-meta">
          <span class="bar-name" :title="item.name">{{ item.name }}</span>
          <span class="bar-value">
            {{ item.value }}{{ unit }}
            <em v-if="total">{{ Math.round((item.value / total) * 100) }}%</em>
          </span>
        </div>
        <div class="bar-track">
          <span
            class="bar-fill"
            :class="tone"
            :style="{ width: `${Math.max(3, (item.value / max) * 100)}%` }"
          />
        </div>
      </div>
    </div>

    <p v-if="!data.length" class="bar-empty">暂无数据</p>
  </div>
</template>

<style scoped>
.bar-rank {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  gap: 9px;
  overflow: hidden;
}

.bar-row {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 0;
}

.bar-index {
  display: grid;
  width: 17px;
  height: 17px;
  flex: 0 0 17px;
  place-items: center;
  border-radius: 5px;
  background: var(--sp-surface-tint);
  color: var(--sp-faint);
  font-size: 10px;
  font-weight: 700;
}

.bar-index.top {
  background: var(--sp-sage);
  color: var(--sp-primary-strong);
}

.bar-body {
  flex: 1;
  min-width: 0;
}

.bar-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 5px;
}

.bar-name {
  overflow: hidden;
  color: var(--sp-text);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bar-value {
  flex: 0 0 auto;
  color: var(--sp-ink);
  font-size: 12px;
  font-weight: 650;
}

.bar-value em {
  margin-left: 5px;
  color: var(--sp-faint);
  font-size: 10px;
  font-style: normal;
  font-weight: 500;
}

.bar-track {
  height: 6px;
  overflow: hidden;
  border-radius: 3px;
  background: #edf2ee;
}

.bar-fill {
  display: block;
  height: 100%;
  border-radius: 3px;
  transition: width 320ms ease;
}

.bar-fill.primary {
  background: linear-gradient(90deg, #1f6b57, #5a9182);
}

.bar-fill.info {
  background: linear-gradient(90deg, #4f6f9f, #8aa2c6);
}

.bar-fill.amber {
  background: linear-gradient(90deg, #c78b3d, #dfb277);
}

.bar-empty {
  margin: auto;
  color: var(--sp-faint);
  font-size: 12px;
}
</style>

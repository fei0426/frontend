<script setup>
import { computed } from 'vue'

/** 办理流转漏斗：名称固定左侧，条宽按最大值等比缩放，避免 0 值行文字不可见。 */
const props = defineProps({
  data: { type: Array, default: () => [] },
  unit: { type: String, default: '单' }
})

const max = computed(() => {
  const peak = Math.max(0, ...props.data.map((item) => Number(item.value) || 0))
  return peak || 1
})

const total = computed(() =>
  props.data.reduce((sum, item) => sum + (Number(item.value) || 0), 0)
)

function widthOf(value) {
  const ratio = (Number(value) || 0) / max.value
  return `${ratio > 0 ? Math.max(ratio * 100, 6) : 0}%`
}
</script>

<template>
  <div class="funnel">
    <div
      v-for="(item, index) in data"
      :key="item.name"
      class="funnel-row"
      :class="{ 'is-empty': !item.value }"
    >
      <span class="funnel-name">{{ item.name }}</span>
      <div class="funnel-track">
        <span
          class="funnel-fill"
          :style="{ width: widthOf(item.value), opacity: 1 - index * 0.08 }"
        />
      </div>
      <span class="funnel-value">
        {{ item.value }}{{ unit }}
        <em v-if="total">{{ Math.round((item.value / total) * 100) }}%</em>
      </span>
    </div>

    <p v-if="!data.length" class="funnel-empty">暂无流转数据</p>
  </div>
</template>

<style scoped>
.funnel {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  overflow: hidden;
}

.funnel-row {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 0;
}

.funnel-name {
  flex: 0 0 52px;
  color: var(--sp-text);
  font-size: 11px;
  font-weight: 560;
}

.funnel-track {
  flex: 1;
  height: 14px;
  overflow: hidden;
  border-radius: 4px;
  background: #eff4f0;
}

.funnel-fill {
  display: block;
  height: 100%;
  border-radius: 4px;
  background: linear-gradient(90deg, #1f6b57, #6ba08f);
  transition: width 320ms ease;
}

.funnel-row.is-empty .funnel-name {
  color: var(--sp-faint);
}

.funnel-value {
  flex: 0 0 74px;
  color: var(--sp-ink);
  font-size: 11px;
  font-weight: 650;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.funnel-row.is-empty .funnel-value {
  color: var(--sp-faint);
  font-weight: 500;
}

.funnel-value em {
  margin-left: 5px;
  color: var(--sp-faint);
  font-size: 10px;
  font-style: normal;
  font-weight: 500;
}

.funnel-empty {
  margin: auto;
  color: var(--sp-faint);
  font-size: 12px;
}
</style>

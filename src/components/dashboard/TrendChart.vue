<script setup>
import { computed } from 'vue'

/**
 * 折线趋势图（纯 SVG，不依赖图表库）。
 * 坐标系用 0~100 的百分比空间 + preserveAspectRatio="none"，
 * 线段用 non-scaling-stroke 保持线宽不随容器比例变形。
 */
const props = defineProps({
  labels: { type: Array, default: () => [] },
  // [{ name, color, values: number[] }]
  series: { type: Array, default: () => [] },
  unit: { type: String, default: '' }
})

const gridLines = [0, 25, 50, 75, 100]

const max = computed(() => {
  const values = props.series.flatMap((item) => item.values || [])
  const peak = Math.max(0, ...values.map((value) => Number(value) || 0))
  if (peak <= 0) return 4
  return Math.max(4, Math.ceil(peak / 4) * 4)
})

function pointsOf(values) {
  const list = (values || []).map((value) => Number(value) || 0)
  if (!list.length) return ''
  if (list.length === 1) {
    const y = 100 - (list[0] / max.value) * 100
    return `0,${y.toFixed(2)} 100,${y.toFixed(2)}`
  }
  return list
    .map((value, index) => {
      const x = (index / (list.length - 1)) * 100
      const y = 100 - (Math.max(0, value) / max.value) * 100
      return `${x.toFixed(2)},${y.toFixed(2)}`
    })
    .join(' ')
}

function areaOf(values) {
  const line = pointsOf(values)
  return line ? `0,100 ${line} 100,100` : ''
}
</script>

<template>
  <div class="trend-chart">
    <div class="trend-head">
      <div class="trend-legend">
        <span v-for="item in series" :key="item.name" class="trend-legend-item">
          <i :style="{ background: item.color }" />
          {{ item.name }}
        </span>
      </div>
      <span class="trend-peak">峰值 {{ max }}{{ unit }}</span>
    </div>

    <div class="trend-plot">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <line
          v-for="y in gridLines"
          :key="y"
          x1="0"
          :y1="y"
          x2="100"
          :y2="y"
          class="trend-grid"
          vector-effect="non-scaling-stroke"
        />
        <template v-for="item in series" :key="item.name">
          <polygon
            :points="areaOf(item.values)"
            :fill="item.color"
            class="trend-area"
          />
          <polyline
            :points="pointsOf(item.values)"
            :stroke="item.color"
            class="trend-line"
            vector-effect="non-scaling-stroke"
          />
        </template>
      </svg>
    </div>

    <div v-if="labels.length" class="trend-labels">
      <span v-for="(label, index) in labels" :key="index">{{ label }}</span>
    </div>
  </div>
</template>

<style scoped>
.trend-chart {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
  gap: 8px;
}

.trend-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.trend-legend {
  display: flex;
  align-items: center;
  gap: 12px;
}

.trend-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--sp-muted);
  font-size: 12px;
}

.trend-legend-item i {
  width: 14px;
  height: 3px;
  border-radius: 2px;
}

.trend-peak {
  color: var(--sp-faint);
  font-size: 11px;
}

.trend-plot {
  position: relative;
  flex: 1;
  min-height: 54px;
}

.trend-plot svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.trend-grid {
  stroke: #e6ece7;
  stroke-width: 1;
  stroke-dasharray: 3 4;
}

.trend-area {
  opacity: 0.13;
}

.trend-line {
  fill: none;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.trend-labels {
  display: flex;
  justify-content: space-between;
  color: var(--sp-faint);
  font-size: 11px;
}
</style>

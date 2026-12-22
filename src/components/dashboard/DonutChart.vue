<script setup>
import { computed } from 'vue'

/** 环形占比图（纯 SVG），右侧带图例。 */
const props = defineProps({
  data: { type: Array, default: () => [] },
  colors: {
    type: Array,
    default: () => ['#1f6b57', '#4f6f9f', '#c78b3d', '#c74b4b', '#7f9c8c', '#b6c3b9']
  },
  size: { type: Number, default: 118 },
  centerLabel: { type: String, default: '' }
})

const RADIUS = 44
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

const total = computed(() =>
  props.data.reduce((sum, item) => sum + (Number(item.value) || 0), 0)
)

const segments = computed(() => {
  let offset = 0
  return props.data.map((item, index) => {
    const value = Number(item.value) || 0
    const ratio = total.value ? value / total.value : 0
    const length = ratio * CIRCUMFERENCE
    const segment = {
      name: item.name,
      value,
      percent: Math.round(ratio * 100),
      color: props.colors[index % props.colors.length],
      dash: `${length.toFixed(2)} ${(CIRCUMFERENCE - length).toFixed(2)}`,
      offset: (-offset).toFixed(2)
    }
    offset += length
    return segment
  })
})
</script>

<template>
  <div class="donut-chart">
    <div class="donut-ring" :style="{ width: `${size}px`, height: `${size}px` }">
      <svg viewBox="0 0 120 120">
        <circle cx="60" cy="60" :r="RADIUS" class="donut-track" />
        <circle
          v-for="segment in segments"
          :key="segment.name"
          cx="60"
          cy="60"
          :r="RADIUS"
          class="donut-seg"
          :stroke="segment.color"
          :stroke-dasharray="segment.dash"
          :stroke-dashoffset="segment.offset"
          transform="rotate(-90 60 60)"
        />
      </svg>
      <div class="donut-center">
        <strong>{{ total }}</strong>
        <span v-if="centerLabel">{{ centerLabel }}</span>
      </div>
    </div>

    <ul class="donut-legend">
      <li v-for="segment in segments" :key="segment.name">
        <i :style="{ background: segment.color }" />
        <span class="donut-name">{{ segment.name }}</span>
        <strong>{{ segment.value }}</strong>
        <em>{{ segment.percent }}%</em>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.donut-chart {
  display: flex;
  align-items: center;
  gap: 18px;
  min-height: 0;
  flex: 1;
}

.donut-ring {
  position: relative;
  flex: 0 0 auto;
}

.donut-ring svg {
  width: 100%;
  height: 100%;
}

.donut-track {
  fill: none;
  stroke: #eef3ef;
  stroke-width: 12;
}

.donut-seg {
  fill: none;
  stroke-width: 12;
  stroke-linecap: butt;
  transition: stroke-dasharray 320ms ease;
}

.donut-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
}

.donut-center strong {
  color: var(--sp-ink);
  font-size: 22px;
  font-weight: 700;
  line-height: 1;
}

.donut-center span {
  color: var(--sp-faint);
  font-size: 11px;
}

.donut-legend {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 9px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.donut-legend li {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
}

.donut-legend i {
  width: 8px;
  height: 8px;
  flex: 0 0 8px;
  border-radius: 2px;
}

.donut-name {
  overflow: hidden;
  flex: 1;
  color: var(--sp-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.donut-legend strong {
  color: var(--sp-text);
  font-weight: 650;
}

.donut-legend em {
  min-width: 34px;
  color: var(--sp-faint);
  font-size: 11px;
  font-style: normal;
  text-align: right;
}
</style>

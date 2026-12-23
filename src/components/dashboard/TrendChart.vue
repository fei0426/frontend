<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import echarts from './echarts-setup'

/**
 * 折线趋势图（ECharts 折线图 + 面积渐变）。
 *
 * <p>生命周期与 DonutChart 一致：init 只做一次、数据更新用 setOption 合并、
 * ResizeObserver 跟随容器、卸载时 dispose。</p>
 *
 * <p>动画策略：入场动画只在首次渲染播放；数据刷新通过 animationDurationUpdate
 * 做 300ms 过渡，避免「每 30 秒轮询一次就整图重播入场动画」。</p>
 */
const props = defineProps({
  labels: { type: Array, default: () => [] },
  // [{ name, color, values: number[] }]
  series: { type: Array, default: () => [] },
  unit: { type: String, default: '' }
})

const chartEl = ref(null)
let chart = null
let observer = null

const max = computed(() => {
  const values = props.series.flatMap((item) => item.values || [])
  const peak = Math.max(0, ...values.map((value) => Number(value) || 0))
  if (peak <= 0) return 4
  return Math.max(4, Math.ceil(peak / 4) * 4)
})

function areaGradient(color) {
  return new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: `${color}33` },
    { offset: 1, color: `${color}00` }
  ])
}

function buildOption() {
  return {
    animation: true,
    animationDuration: 420,
    animationDurationUpdate: 300,
    animationEasingUpdate: 'cubicOut',
    grid: { left: 8, right: 8, top: 8, bottom: 20, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'line', lineStyle: { color: '#c7d3ca', type: 'dashed' } },
      valueFormatter: (value) => `${value}${props.unit}`
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: props.labels,
      axisLine: { lineStyle: { color: '#e6ece7' } },
      axisTick: { show: false },
      axisLabel: { color: '#8a9a92', fontSize: 11, margin: 8 }
    },
    yAxis: {
      type: 'value',
      max: max.value,
      splitNumber: 4,
      axisLabel: { color: '#8a9a92', fontSize: 11 },
      splitLine: { lineStyle: { color: '#e6ece7', type: 'dashed' } }
    },
    series: props.series.map((item) => ({
      name: item.name,
      type: 'line',
      smooth: true,
      showSymbol: false,
      symbolSize: 6,
      lineStyle: { width: 2, color: item.color },
      itemStyle: { color: item.color },
      areaStyle: { color: areaGradient(item.color) },
      data: (item.values || []).map((value) => Number(value) || 0),
      emphasis: { focus: 'series' }
    }))
  }
}

function render() {
  if (!chart) return
  // 系列数量可能变化（不同统计口径），用 replaceMerge 清掉多余系列，配置其余部分保留
  chart.setOption(buildOption(), { replaceMerge: ['series'], lazyUpdate: true })
}

onMounted(async () => {
  // 折线图容器高度来自 flex:1，挂载当帧可能还是 0，等一帧再 init
  await nextTick()
  chart = echarts.init(chartEl.value)
  render()
  observer = new ResizeObserver(() => {
    if (chart) chart.resize()
  })
  observer.observe(chartEl.value)
})

watch(
  () => [props.labels, props.series],
  () => render(),
  { deep: true }
)

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  chart?.dispose()
  chart = null
})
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

    <div ref="chartEl" class="trend-plot" />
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
  min-height: 96px;
}
</style>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import echarts from './echarts-setup'

/**
 * 环形占比图（ECharts 饼图），右侧带自定义图例。
 *
 * <p>生命周期约定（答辩要点）：</p>
 * <ul>
 *   <li>实例只在 onMounted 创建一次，数据更新走 setOption 合并，不重复 init，
 *       所以不会出现「每次刷新动画重播」；</li>
 *   <li>ResizeObserver 监听容器尺寸，容器变化时 chart.resize()，替代 window.resize 全局监听；</li>
 *   <li>onBeforeUnmount 里 disconnect 监听并 dispose 实例，否则 canvas、事件监听、
 *       内部定时器都会残留，切页多次就是内存泄漏。</li>
 * </ul>
 */
const props = defineProps({
  data: { type: Array, default: () => [] },
  colors: {
    type: Array,
    default: () => ['#1f6b57', '#4f6f9f', '#c78b3d', '#c74b4b', '#7f9c8c', '#b6c3b9']
  },
  size: { type: Number, default: 118 },
  centerLabel: { type: String, default: '' }
})

const chartEl = ref(null)
let chart = null
let observer = null

const total = computed(() =>
  props.data.reduce((sum, item) => sum + (Number(item.value) || 0), 0)
)

const segments = computed(() =>
  props.data.map((item, index) => {
    const value = Number(item.value) || 0
    return {
      name: item.name,
      value,
      percent: total.value ? Math.round((value / total.value) * 100) : 0,
      color: props.colors[index % props.colors.length]
    }
  })
)

function buildOption() {
  return {
    color: props.colors,
    // 首次渲染播一次入场动画；后续数据更新只做平滑过渡，不重播
    animation: true,
    animationDuration: 420,
    animationDurationUpdate: 300,
    animationEasingUpdate: 'cubicOut',
    tooltip: {
      trigger: 'item',
      formatter: '{b}: {c} ({d}%)'
    },
    // 中心总计用 title 绘制：图表 resize 时跟随缩放，不需要额外的 DOM 覆盖层同步位置
    title: {
      text: String(total.value),
      subtext: props.centerLabel,
      left: 'center',
      top: 'center',
      itemGap: 2,
      textStyle: { fontSize: 22, fontWeight: 700, color: '#243b32' },
      subtextStyle: { fontSize: 11, color: '#8a9a92' }
    },
    series: [
      {
        type: 'pie',
        radius: ['62%', '92%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: true,
        label: { show: false },
        labelLine: { show: false },
        itemStyle: { borderColor: '#ffffff', borderWidth: 2 },
        emphasis: { scaleSize: 4 },
        data: segments.value.map((item) => ({ name: item.name, value: item.value }))
      }
    ]
  }
}

function render() {
  if (!chart) return
  // replaceMerge 只替换 series：旧配置复用，避免整图重建造成动画重播和闪烁
  chart.setOption(buildOption(), { replaceMerge: ['series'], lazyUpdate: true })
}

onMounted(async () => {
  // 等一帧再 init：大屏用 transform:scale 布局，容器尺寸在挂载当帧可能还没算出来，
  // 提前 init 会拿到 0 宽高（ECharts 会警告并画成空白）
  await nextTick()
  chart = echarts.init(chartEl.value)
  render()
  observer = new ResizeObserver(() => {
    if (chart) chart.resize()
  })
  observer.observe(chartEl.value)
})

watch(
  () => [props.data, props.colors, props.centerLabel],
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
  <div class="donut-chart">
    <div ref="chartEl" class="donut-ring" :style="{ width: `${size}px`, height: `${size}px` }" />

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

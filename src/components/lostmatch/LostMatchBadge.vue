<script setup>
import { computed } from 'vue'

/**
 * 匹配相关的小标签。
 * 高相似用低饱和青绿（故意不用「成功」纯绿），可能相似用中性灰蓝，
 * 避免让用户以为系统已经「识别成功」。
 */
const props = defineProps({
  // confidence 显示相似等级，status 显示处理状态
  kind: { type: String, default: 'confidence' },
  value: { type: String, default: '' }
})

const config = computed(() => {
  if (props.kind === 'status') {
    if (props.value === 'CONFIRMED') return { text: '已确认', tone: 'confirmed' }
    if (props.value === 'REJECTED') return { text: '已排除', tone: 'rejected' }
    if (props.value === 'VIEWED') return { text: '已查看', tone: 'neutral' }
    return { text: '待确认', tone: 'neutral' }
  }
  if (props.value === 'HIGH') return { text: '高相似', tone: 'high' }
  if (props.value === 'RECOMMEND') return { text: '可能相似', tone: 'recommend' }
  return { text: '参考信息', tone: 'neutral' }
})
</script>

<template>
  <span class="match-badge" :class="'is-' + config.tone">{{ config.text }}</span>
</template>

<style scoped>
.match-badge {
  display: inline-flex;
  min-height: 20px;
  align-items: center;
  padding: 0 7px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 620;
  line-height: 20px;
  white-space: nowrap;
}

.match-badge.is-high {
  background: #e3f0ec;
  color: #1f6b57;
}

.match-badge.is-recommend {
  background: #eaeef3;
  color: #4a5b6b;
}

.match-badge.is-neutral {
  background: #f0f2f0;
  color: #6e7a73;
}

.match-badge.is-confirmed {
  background: #e6efe9;
  color: #2d6b52;
}

.match-badge.is-rejected {
  background: #f2eeee;
  color: #8a6a68;
}
</style>

<script setup>
/**
 * 「这是我的物品」/「不是同一件物品」的二次确认。
 * 明确告诉用户：只记录对相似结果的判断，不会自动完成认领。
 */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  action: { type: String, default: 'CONFIRMED' },
  candidateTitle: { type: String, default: '' },
  loading: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue', 'confirm'])

function close() {
  emit('update:modelValue', false)
}

function submit() {
  emit('confirm', props.action)
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    width="420px"
    align-center
    append-to-body
    :close-on-click-modal="!loading"
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <template #header>
      <span class="confirm-title">
        {{ action === 'CONFIRMED' ? '确认这是你的物品吗？' : '确认不是同一件物品吗？' }}
      </span>
    </template>

    <p class="confirm-text">
      {{
        action === 'CONFIRMED'
          ? '这只会记录你对相似结果的判断，不会自动完成认领。确认后可以查看拾得者联系方式，认领仍走原有流程。'
          : '排除后这条候选会变灰并保留记录，系统不会再用它提醒你。'
      }}
    </p>
    <p v-if="candidateTitle" class="confirm-target">候选物品：{{ candidateTitle }}</p>

    <template #footer>
      <el-button :disabled="loading" @click="close">取消</el-button>
      <el-button type="primary" :loading="loading" @click="submit">
        {{ action === 'CONFIRMED' ? '确认相似' : '确认排除' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.confirm-title {
  color: var(--sp-ink);
  font-size: 16px;
  font-weight: 650;
}

.confirm-text {
  margin: 0;
  color: var(--sp-text);
  font-size: 13px;
  line-height: 1.8;
}

.confirm-target {
  margin: 10px 0 0;
  color: var(--sp-muted);
  font-size: 12px;
}
</style>

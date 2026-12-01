<template>
  <section class="page-shell">
    <header v-if="title || $slots.actions" class="page-shell-head">
      <div class="page-shell-heading">
        <h1 v-if="title" class="page-shell-title">{{ title }}</h1>
        <p v-if="subtitle" class="page-shell-subtitle">{{ subtitle }}</p>
      </div>
      <div v-if="$slots.actions" class="page-shell-actions">
        <slot name="actions" />
      </div>
    </header>

    <div v-if="loading" class="page-shell-loading">
      <slot name="skeleton">
        <PageSkeleton :variant="skeleton" :rows="skeletonRows" />
      </slot>
    </div>
    <div v-else class="page-shell-body">
      <slot />
    </div>
  </section>
</template>

<script setup>
import PageSkeleton from './PageSkeleton.vue'

defineProps({
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  skeleton: { type: String, default: 'list' },
  skeletonRows: { type: Number, default: 4 }
})
</script>

<style scoped>
.page-shell {
  display: flex;
  flex-direction: column;
  min-height: 100%;
}
.page-shell-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 24px;
}
.page-shell-title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: #1f2d3d;
  letter-spacing: .2px;
}
.page-shell-subtitle {
  margin: 6px 0 0;
  font-size: 13px;
  color: #8a94a6;
}
.page-shell-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.page-shell-body {
  flex: 1;
  min-height: 0;
}
</style>

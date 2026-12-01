<template>
  <div class="page-skeleton" :class="`is-${variant}`" aria-busy="true" aria-live="polite">
    <div v-if="showTitle" class="sk-head">
      <div class="sk-title" />
      <div class="sk-subtitle" />
    </div>
    <div v-for="n in rows" :key="n" class="sk-row">
      <div class="sk-thumb" />
      <div class="sk-lines">
        <div class="sk-line" />
        <div class="sk-line is-short" />
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  variant: { type: String, default: 'list' },
  rows: { type: Number, default: 4 },
  showTitle: { type: Boolean, default: true }
})
</script>

<style scoped>
.page-skeleton {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px 0;
}
.sk-head {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 2px;
}
.sk-title,
.sk-subtitle,
.sk-line,
.sk-thumb {
  background: linear-gradient(90deg, #eef1f6 25%, #f7f9fc 37%, #eef1f6 63%);
  background-size: 400% 100%;
  animation: sk-shimmer 1.4s ease infinite;
  border-radius: 6px;
}
.sk-title {
  width: 180px;
  height: 20px;
}
.sk-subtitle {
  width: 280px;
  height: 12px;
}
.sk-row {
  display: flex;
  gap: 12px;
  align-items: center;
}
.sk-thumb {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  flex: none;
}
.sk-lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sk-line {
  height: 12px;
}
.sk-line.is-short {
  width: 55%;
}
.is-table .sk-thumb {
  width: 28px;
  height: 28px;
  border-radius: 6px;
}
.is-card {
  flex-direction: row;
  flex-wrap: wrap;
}
.is-card .sk-row {
  flex: 1 1 220px;
  flex-direction: column;
  align-items: stretch;
  padding: 14px;
  border: 1px solid #eef1f6;
  border-radius: 12px;
}
.is-card .sk-thumb {
  width: 100%;
  height: 96px;
}
@keyframes sk-shimmer {
  0% { background-position: 100% 50%; }
  100% { background-position: 0 50%; }
}
@media (prefers-reduced-motion: reduce) {
  .sk-title,
  .sk-subtitle,
  .sk-line,
  .sk-thumb { animation: none; }
}
</style>

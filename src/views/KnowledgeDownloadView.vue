<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { Download, Search } from '@element-plus/icons-vue'

import {
  downloadKnowledgeDocument,
  knowledgeCategories,
  searchKnowledgeDocuments
} from '../api/knowledge'

const docs = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const keyword = ref('')
const category = ref(null)
const engine = ref('')
const tookMillis = ref(0)
// 深分页：page → 打开该页所需的 search_after 游标；跳页没有游标时退回 from/size
const cursors = ref({})
const usingCursor = ref(false)
const downloadingId = ref(null)
let searchTimer
let requestSequence = 0

const categoryLabel = computed(() => {
  const map = new Map(knowledgeCategories.map((item) => [item.code, item.label]))
  return (code) => map.get(code) || '其他'
})

const downloadCount = computed(() => docs.value.filter((item) => item.fileName).length)
const engineText = computed(() => {
  if (engine.value === 'elasticsearch') return `ES 全文检索 · ${tookMillis.value} ms`
  if (engine.value === 'mysql') return `MySQL 降级检索 · ${tookMillis.value} ms`
  return ''
})

async function loadDocs() {
  const sequence = ++requestSequence
  loading.value = true
  const searchAfter = cursors.value[page.value]
  usingCursor.value = Boolean(searchAfter)
  try {
    const data = await searchKnowledgeDocuments({
      keyword: keyword.value.trim(),
      category: category.value ?? undefined,
      page: page.value,
      size: pageSize.value,
      searchAfter
    })
    if (sequence !== requestSequence) return
    docs.value = (data.records || []).map((hit) => ({
      ...hit.document,
      titleHighlights: hit.titleHighlights || [],
      contentHighlights: hit.contentHighlights || []
    }))
    total.value = Number(data.total || 0)
    engine.value = data.engine || ''
    tookMillis.value = Number(data.tookMillis || 0)
    // 服务端给出下一页游标：用游标打开下一页，不再依赖 from 偏移，深翻页成本恒定
    const next = data.nextSearchAfter
    if (next) {
      cursors.value = { ...cursors.value, [page.value + 1]: next }
    }
  } catch (error) {
    if (sequence === requestSequence) {
      docs.value = []
      total.value = 0
      engine.value = ''
      ElMessage.error(error.message || '加载学习资料失败')
    }
  } finally {
    if (sequence === requestSequence) loading.value = false
  }
}

watch([keyword, category], () => {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => {
    page.value = 1
    // 换了查询条件，旧游标全部作废（游标只在同一次查询内有效）
    cursors.value = {}
    loadDocs()
  }, 300)
})

function handleSizeChange() {
  page.value = 1
  cursors.value = {}
  loadDocs()
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// 后端只返回纯文本片段；先转义再染色，避免资料正文里的 HTML 被当成标签执行
function highlightText(value) {
  const text = String(value ?? '')
  const terms = [...new Set(keyword.value.trim().split(/\s+/).filter(Boolean))]
    .sort((left, right) => right.length - left.length)
  if (!terms.length) return escapeHtml(text)
  const pattern = new RegExp(terms.map(escapeRegExp).join('|'), 'gi')
  let output = ''
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    output += escapeHtml(text.slice(cursor, match.index))
    output += `<mark>${escapeHtml(match[0])}</mark>`
    cursor = match.index + match[0].length
  }
  return output + escapeHtml(text.slice(cursor))
}

async function download(row) {
  if (!row.fileName) {
    ElMessage.warning('该资料没有附件，可直接在问答中查看内容')
    return
  }
  downloadingId.value = row.id
  try {
    const blob = await downloadKnowledgeDocument(row.id)
    const url = window.URL.createObjectURL(new Blob([blob]))
    const link = window.document.createElement('a')
    link.href = url
    link.download = row.fileName || `knowledge-${row.id}`
    window.document.body.appendChild(link)
    link.click()
    window.document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
    ElMessage.success('开始下载')
  } catch (error) {
    ElMessage.error(error.message || '下载失败')
  } finally {
    downloadingId.value = null
  }
}

function formatSize(size) {
  if (!size) return '-'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

onMounted(loadDocs)
onBeforeUnmount(() => {
  window.clearTimeout(searchTimer)
  requestSequence += 1
})
</script>

<template>
  <div class="resource-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">学习资料</h1>
        <p class="page-desc">支持按标题、来源与正文全文检索，教师与管理员发布的资料可在此下载。</p>
      </div>
    </header>

    <section class="resource-stats">
      <div class="stat-card"><span>当前检索结果</span><strong>{{ total }}</strong></div>
      <div class="stat-card"><span>本页可下载附件</span><strong class="green">{{ downloadCount }}</strong></div>
    </section>

    <section class="panel resource-panel" v-loading="loading">
      <div class="toolbar">
        <el-input
          v-model="keyword"
          :prefix-icon="Search"
          placeholder="搜索标题、来源或正文"
          clearable
          class="search-input"
        />
        <el-select v-model="category" placeholder="全部类别" clearable class="filter-select">
          <el-option
            v-for="item in knowledgeCategories"
            :key="item.code"
            :label="item.label"
            :value="item.code"
          />
        </el-select>
        <span v-if="engineText" class="engine-label" :class="{ fallback: engine === 'mysql' }">
          {{ engineText }}
          <em v-if="usingCursor" class="deep-paging">· 深分页 search_after</em>
        </span>
        <span class="toolbar-count">共 {{ total }} 条</span>
      </div>

      <el-table :data="docs" stripe empty-text="暂无匹配的已发布资料">
        <el-table-column prop="title" label="标题" min-width="280">
          <template #default="{ row }">
            <div class="document-cell">
              <div class="title-cell">
                <strong v-html="highlightText(row.title)"></strong>
                <span v-if="row.docVersion" class="version">v{{ row.docVersion }}</span>
              </div>
              <p
                v-if="row.contentHighlights.length"
                class="match-snippet"
                v-html="highlightText(row.contentHighlights[0])"
              ></p>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="类别" width="110">
          <template #default="{ row }">
            <el-tag effect="plain">{{ categoryLabel(row.categoryCode) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="source" label="来源" width="140" />
        <el-table-column label="上传人" width="100">
          <template #default="{ row }">
            {{ row.uploaderName || '—' }}
          </template>
        </el-table-column>
        <el-table-column label="附件" min-width="200">
          <template #default="{ row }">
            <span v-if="row.fileName" class="file-cell">
              {{ row.fileName }}<em v-if="row.fileSize">（{{ formatSize(row.fileSize) }}）</em>
            </span>
            <span v-else class="muted">无附件</span>
          </template>
        </el-table-column>
        <el-table-column prop="updateTime" label="更新时间" width="170" />
        <el-table-column label="操作" width="110" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="row.fileName"
              text
              type="primary"
              :icon="Download"
              :loading="downloadingId === row.id"
              @click="download(row)"
            >
              下载
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="total > 0" class="pagination">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @current-change="loadDocs"
          @size-change="handleSizeChange"
        />
      </div>
    </section>
  </div>
</template>

<style scoped>
.resource-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}

.page-title {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
}

.page-desc {
  margin: 6px 0 0;
  color: #8a94a6;
  font-size: 13px;
}

.resource-stats {
  display: flex;
  gap: 16px;
}

.stat-card {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px 20px;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
}

.stat-card span {
  color: #8a94a6;
  font-size: 13px;
}

.stat-card strong {
  font-size: 24px;
}

.stat-card strong.green {
  color: #16a34a;
}

.panel {
  padding: 18px 20px 8px;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
}

.toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 14px;
}

.search-input {
  width: 320px;
  max-width: 100%;
}

.filter-select {
  width: 140px;
}

.engine-label {
  padding: 4px 9px;
  border-radius: 10px;
  background: #ecfdf5;
  color: #059669;
  font-size: 12px;
}

.engine-label.fallback {
  background: #fff7ed;
  color: #d97706;
}

.deep-paging {
  font-style: normal;
  opacity: 0.75;
}

.toolbar-count {
  margin-left: auto;
  color: #8a94a6;
  font-size: 13px;
}

.document-cell :deep(mark) {
  padding: 0 2px;
  border-radius: 2px;
  background: #fef08a;
  color: inherit;
}

.match-snippet {
  margin: 6px 0 0;
  color: #64748b;
  font-size: 12px;
  line-height: 1.6;
  white-space: normal;
}

.title-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

.version {
  padding: 0 6px;
  border-radius: 8px;
  background: #eef2ff;
  color: #4f46e5;
  font-size: 12px;
}

.file-cell em {
  color: #8a94a6;
  font-style: normal;
  font-size: 12px;
}

.muted {
  color: #b0b7c3;
  font-size: 13px;
}

.pagination {
  display: flex;
  justify-content: flex-end;
  padding: 16px 0 10px;
  overflow-x: auto;
}
</style>

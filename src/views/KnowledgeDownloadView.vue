<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { Download, Search } from '@element-plus/icons-vue'

import {
  downloadKnowledgeDocument,
  knowledgeCategories,
  listKnowledgeDocuments
} from '../api/knowledge'

const docs = ref([])
const loading = ref(false)
const keyword = ref('')
const category = ref(null)
const downloadingId = ref(null)

const categoryLabel = computed(() => {
  const map = new Map(knowledgeCategories.map((item) => [item.code, item.label]))
  return (code) => map.get(code) || '其他'
})

const filtered = computed(() => {
  const text = (keyword.value || '').trim().toLowerCase()
  if (!text) return docs.value
  return docs.value.filter((item) => {
    return [item.title, item.source, item.docNo, item.fileName]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(text))
  })
})

const downloadCount = computed(() => docs.value.filter((item) => item.fileName).length)

async function loadDocs() {
  loading.value = true
  try {
    // 学生只看到已发布（publishStatus = 2）的资料
    docs.value = await listKnowledgeDocuments({ status: 2 })
  } catch (error) {
    ElMessage.error(error.message || '加载学习资料失败')
  } finally {
    loading.value = false
  }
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
</script>

<template>
  <div class="resource-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">学习资料</h1>
        <p class="page-desc">教师与管理员发布的资料，点击即可下载。</p>
      </div>
    </header>

    <section class="resource-stats">
      <div class="stat-card"><span>资料总数</span><strong>{{ docs.length }}</strong></div>
      <div class="stat-card"><span>可下载附件</span><strong class="green">{{ downloadCount }}</strong></div>
    </section>

    <section class="panel resource-panel" v-loading="loading">
      <div class="toolbar">
        <el-input
          v-model="keyword"
          :prefix-icon="Search"
          placeholder="搜索标题、来源或文件名"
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
        <span class="toolbar-count">共 {{ filtered.length }} 条</span>
      </div>

      <el-table :data="filtered" stripe empty-text="暂无已发布的资料">
        <el-table-column prop="title" label="标题" min-width="220">
          <template #default="{ row }">
            <div class="title-cell">
              <strong>{{ row.title }}</strong>
              <span v-if="row.docVersion" class="version">v{{ row.docVersion }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="类别" width="110">
          <template #default="{ row }">
            <el-tag effect="plain">{{ categoryLabel(row.category) }}</el-tag>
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
  gap: 12px;
  margin-bottom: 14px;
}

.search-input {
  max-width: 280px;
}

.filter-select {
  width: 140px;
}

.toolbar-count {
  margin-left: auto;
  color: #8a94a6;
  font-size: 13px;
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
</style>

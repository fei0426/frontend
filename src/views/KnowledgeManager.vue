<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { ElMessageBox } from 'element-plus/es/components/message-box/index'
import { Delete, Edit, Plus, Search, Upload, View } from '@element-plus/icons-vue'

import {
  createKnowledgeDocument,
  deleteKnowledgeDocument,
  downloadKnowledgeDocument,
  getKnowledgeDocument,
  knowledgeCategories,
  knowledgeStatuses,
  listKnowledgeDocuments,
  publishKnowledgeDocument,
  updateKnowledgeDocument
} from '../api/knowledge'

const docs = ref([])
const loading = ref(false)
const dialogVisible = ref(false)
const detailVisible = ref(false)
const currentDetail = ref(null)
const submitting = ref(false)
const formRef = ref(null)
const uploadFiles = ref([])
const keyword = ref('')
const category = ref(null)
const status = ref(null)

const form = reactive({
  id: null,
  title: '',
  category: 4,
  source: '',
  docVersion: 'V1.0',
  tags: '',
  content: '',
  effectiveTime: '',
  expireTime: '',
  permissionScope: ''
})

const formRules = {
  title: [{ required: true, message: '请输入标题', trigger: 'blur' }],
  content: [
    {
      validator: (_rule, value, callback) => {
        if (String(value || '').trim() || uploadFiles.value.length > 0) {
          callback()
          return
        }
        callback(new Error('请输入正文或上传文件'))
      },
      trigger: ['blur', 'change']
    }
  ]
}

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return docs.value.filter((document) => {
    const matchesKeyword =
      !kw ||
      document.title?.toLowerCase().includes(kw) ||
      document.docNo?.toLowerCase().includes(kw) ||
      document.source?.toLowerCase().includes(kw)
    return (
      matchesKeyword &&
      (!category.value || document.categoryCode === category.value) &&
      (status.value === null || document.publishStatus === status.value)
    )
  })
})

const stats = computed(() => ({
  total: docs.value.length,
  published: docs.value.filter((item) => item.publishStatus === 2).length,
  reviewing: docs.value.filter((item) => item.publishStatus === 1).length,
  draft: docs.value.filter((item) => item.publishStatus === 0).length
}))

onMounted(loadDocs)

async function loadDocs() {
  loading.value = true
  try {
    docs.value = await listKnowledgeDocuments()
  } catch (error) {
    ElMessage.error(error.message || '加载知识库失败')
  } finally {
    loading.value = false
  }
}

function resetForm() {
  Object.assign(form, {
    id: null,
    title: '',
    category: 4,
    source: '',
    docVersion: 'V1.0',
    tags: '',
    content: '',
    effectiveTime: '',
    expireTime: '',
    permissionScope: ''
  })
  uploadFiles.value = []
  formRef.value?.clearValidate()
}

function openCreate() {
  resetForm()
  dialogVisible.value = true
}

async function openEdit(document) {
  try {
    const detail = await getKnowledgeDocument(document.id)
    const row = detail.document
    Object.assign(form, {
      id: row.id,
      title: row.title,
      category: row.categoryCode,
      source: row.source || '',
      docVersion: row.docVersion,
      tags: detail.chunks?.[0]?.tags || '',
      content: detail.content || '',
      effectiveTime: row.effectiveTime || '',
      expireTime: row.expireTime || '',
      permissionScope: row.permissionScope || ''
    })
    uploadFiles.value = []
    dialogVisible.value = true
  } catch (error) {
    ElMessage.error(error.message || '加载文档详情失败')
  }
}

async function openDetail(document) {
  try {
    currentDetail.value = await getKnowledgeDocument(document.id)
    detailVisible.value = true
  } catch (error) {
    ElMessage.error(error.message || '加载切片失败')
  }
}

async function submitForm() {
  try {
    await formRef.value.validate()
  } catch {
    return
  }
  const file = uploadFiles.value[0]?.raw
  const formData = new FormData()
  formData.append('title', form.title.trim())
  formData.append('category', String(form.category))
  formData.append('source', form.source || '')
  formData.append('docVersion', form.docVersion || 'V1.0')
  formData.append('tags', form.tags || '')
  formData.append('content', form.content || '')
  formData.append('permissionScope', form.permissionScope || '')
  if (form.effectiveTime) formData.append('effectiveTime', form.effectiveTime)
  if (form.expireTime) formData.append('expireTime', form.expireTime)
  if (file) formData.append('file', file)

  submitting.value = true
  try {
    if (form.id) {
      await updateKnowledgeDocument(form.id, formData)
      ElMessage.success('知识文档已更新并重新切片')
    } else {
      await createKnowledgeDocument(formData)
      ElMessage.success('知识文档已创建')
    }
    dialogVisible.value = false
    await loadDocs()
  } catch (error) {
    ElMessage.error(error.message || '保存知识文档失败')
  } finally {
    submitting.value = false
  }
}

async function downloadFile(row) {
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
  } catch (error) {
    ElMessage.error(error.message || '下载失败')
  }
}

async function publish(document) {
  try {
    await publishKnowledgeDocument(document.id)
    ElMessage.success('知识文档已发布')
    await loadDocs()
  } catch (error) {
    ElMessage.error(error.message || '发布失败')
  }
}

async function remove(document) {
  try {
    await ElMessageBox.confirm(`确定删除“${document.title}”吗？`, '删除知识文档', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  try {
    await deleteKnowledgeDocument(document.id)
    docs.value = docs.value.filter((row) => row.id !== document.id)
    ElMessage.success('知识文档已删除')
  } catch (error) {
    ElMessage.error(error.message || '删除失败')
  }
}

function statusType(statusCode) {
  if (statusCode === 2) return 'success'
  if (statusCode === 1) return 'warning'
  return 'info'
}
</script>

<template>
  <div class="knowledge-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">知识库管理</h1>
        <p class="page-desc">维护智能问答使用的校园知识、发布状态和版本内容。</p>
      </div>
      <el-button
        v-permission="'qa:knowledge:add'"
        type="primary"
        :icon="Plus"
        @click="openCreate"
      >
        新增知识
      </el-button>
    </header>

    <section class="knowledge-stats">
      <div class="stat-card"><span>知识总数</span><strong>{{ stats.total }}</strong></div>
      <div class="stat-card"><span>已发布</span><strong class="green">{{ stats.published }}</strong></div>
      <div class="stat-card"><span>待审核</span><strong class="orange">{{ stats.reviewing }}</strong></div>
      <div class="stat-card"><span>草稿</span><strong>{{ stats.draft }}</strong></div>
    </section>

    <section class="panel knowledge-panel" v-loading="loading">
      <div class="toolbar">
        <el-input
          v-model="keyword"
          :prefix-icon="Search"
          placeholder="搜索标题、编号或来源"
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
        <el-select v-model="status" placeholder="全部状态" clearable class="filter-select">
          <el-option
            v-for="item in knowledgeStatuses"
            :key="item.code"
            :label="item.label"
            :value="item.code"
          />
        </el-select>
        <span class="toolbar-count">共 {{ filtered.length }} 条</span>
      </div>

      <el-empty v-if="!filtered.length" description="没有匹配的知识文档" />

      <el-table v-else :data="filtered" border stripe>
        <el-table-column label="知识标题" min-width="260">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row)">
              {{ row.title }}
            </el-button>
          </template>
        </el-table-column>
        <el-table-column prop="categoryName" label="分类" width="110" />
        <el-table-column prop="docVersion" label="版本" width="80" />
        <el-table-column prop="chunkCount" label="切片" width="80" />
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="statusType(row.publishStatus)" effect="plain">
              {{ row.statusName }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="附件" min-width="180">
          <template #default="{ row }">
            <el-button
              v-if="row.fileName"
              link
              type="primary"
              @click="downloadFile(row)"
            >
              {{ row.fileName }}
            </el-button>
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>
        <el-table-column prop="source" label="来源" min-width="150" show-overflow-tooltip />
        <el-table-column label="上传人" width="110">
          <template #default="{ row }">
            {{ row.uploaderName || '—' }}
          </template>
        </el-table-column>
        <el-table-column prop="updateTime" label="更新时间" width="170" show-overflow-tooltip />
        <el-table-column label="操作" width="250" fixed="right">
          <template #default="{ row }">
            <el-button
              v-permission="'qa:knowledge:list'"
              link
              type="primary"
              :icon="View"
              @click="openDetail(row)"
            >
              切片
            </el-button>
            <el-button
              v-permission="'qa:knowledge:edit'"
              link
              type="primary"
              :icon="Edit"
              @click="openEdit(row)"
            >
              编辑
            </el-button>
            <el-button
              v-if="row.publishStatus !== 2"
              v-permission="'qa:knowledge:publish'"
              link
              type="success"
              :icon="Upload"
              @click="publish(row)"
            >
              发布
            </el-button>
            <el-button
              v-permission="'qa:knowledge:delete'"
              link
              type="danger"
              :icon="Delete"
              @click="remove(row)"
            >
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-dialog
      v-model="dialogVisible"
      :title="form.id ? '编辑知识文档' : '新增知识文档'"
      width="720px"
      :close-on-click-modal="false"
    >
      <el-form
        ref="formRef"
        :model="form"
        label-width="88px"
        :rules="formRules"
      >
        <el-form-item label="标题" prop="title">
          <el-input v-model="form.title" maxlength="255" show-word-limit />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="分类">
            <el-select v-model="form.category">
              <el-option
                v-for="item in knowledgeCategories"
                :key="item.code"
                :label="item.label"
                :value="item.code"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="版本">
            <el-input v-model="form.docVersion" />
          </el-form-item>
        </div>
        <el-form-item label="来源">
          <el-input v-model="form.source" placeholder="例如：学校官网、教务处文件" />
        </el-form-item>
        <el-form-item label="标签">
          <el-input v-model="form.tags" placeholder="多个标签用逗号分隔" />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="生效时间">
            <el-date-picker
              v-model="form.effectiveTime"
              type="datetime"
              value-format="YYYY-MM-DDTHH:mm:ss"
              clearable
            />
          </el-form-item>
          <el-form-item label="失效时间">
            <el-date-picker
              v-model="form.expireTime"
              type="datetime"
              value-format="YYYY-MM-DDTHH:mm:ss"
              clearable
            />
          </el-form-item>
        </div>
        <el-form-item label="可见权限">
          <el-input
            v-model="form.permissionScope"
            placeholder="留空表示所有登录用户，多个权限码用逗号分隔"
          />
        </el-form-item>
        <el-form-item label="文档文件">
          <el-upload
            v-model:file-list="uploadFiles"
            :auto-upload="false"
            :limit="1"
            accept=".txt,.md,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.zip,.rar,.7z"
          >
            <el-button :icon="Upload">选择资料文件</el-button>
          </el-upload>
          <span class="form-hint">最大 100 MB；TXT / Markdown 会自动作为正文入切片，其他类型作为附件供下载</span>
        </el-form-item>
        <el-form-item label="正文" prop="content">
          <el-input
            v-model="form.content"
            type="textarea"
            :rows="12"
            maxlength="100000"
            show-word-limit
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitForm">
          保存并重新切片
        </el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="detailVisible" title="知识切片" size="560px">
      <template v-if="currentDetail">
        <h3 class="detail-title">{{ currentDetail.document.title }}</h3>
        <p class="detail-meta">
          {{ currentDetail.document.categoryName }} · {{ currentDetail.document.docVersion }}
          · {{ currentDetail.document.chunkCount }} 个切片
        </p>
        <div class="chunk-list">
          <article
            v-for="chunk in currentDetail.chunks"
            :key="chunk.id"
            class="chunk-item"
          >
            <span>切片 {{ chunk.chunkIndex }}</span>
            <p>{{ chunk.content }}</p>
            <small v-if="chunk.tags">标签：{{ chunk.tags }}</small>
          </article>
        </div>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped>
.knowledge-page {
  max-width: 1480px;
  margin: 0 auto;
}

.knowledge-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 18px;
}

.stat-card {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 16px 18px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-panel);
  background: var(--sp-surface);
  color: var(--sp-muted);
  font-size: 12px;
}

.stat-card strong {
  color: var(--sp-ink);
  font-size: 24px;
}

.stat-card strong.green { color: var(--sp-primary); }
.stat-card strong.orange { color: var(--sp-amber); }

.knowledge-panel {
  padding: 18px 20px 22px;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.search-input { width: 280px; }
.filter-select { width: 140px; }
.toolbar-count {
  margin-left: auto;
  color: var(--sp-muted);
  font-size: 11px;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.form-grid :deep(.el-select),
.form-grid :deep(.el-date-editor) {
  width: 100%;
}

.form-hint {
  margin-left: 10px;
  color: var(--sp-faint);
  font-size: 10px;
}

.detail-title {
  margin: 0 0 6px;
  color: var(--sp-ink);
  font-size: 18px;
}

.detail-meta {
  margin: 0 0 18px;
  color: var(--sp-muted);
  font-size: 12px;
}

.chunk-list {
  display: grid;
  gap: 12px;
}

.chunk-item {
  padding: 14px;
  border: 1px solid var(--sp-border);
  border-radius: 8px;
  background: var(--sp-surface-soft);
}

.chunk-item span {
  color: var(--sp-primary-strong);
  font-size: 11px;
  font-weight: 650;
}

.chunk-item p {
  margin: 8px 0;
  color: var(--sp-text);
  font-size: 13px;
  line-height: 1.7;
}

.chunk-item small {
  color: var(--sp-muted);
}

@media (max-width: 900px) {
  .knowledge-stats {
    grid-template-columns: repeat(2, 1fr);
  }

  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>

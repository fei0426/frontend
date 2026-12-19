<script setup>
import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { ElMessageBox } from 'element-plus/es/components/message-box/index'
import { listFiles, downloadRange, deleteFile } from '../api/file'
import PageContainer from '../components/PageContainer.vue'
import { calcBlobSha256, normalizeDigest } from '../utils/fileDigest'

const DOWNLOAD_CHUNK = 2 * 1024 * 1024 // 每段 2MB

const files = ref([])
const loading = ref(false)
const tasks = ref([])
const parts = new Map() // 每个文件已下载完成的分段 Blob
const controllers = new Map() // 用于暂停当前请求

async function removeFile(file) {
  try {
    await ElMessageBox.confirm(`确定删除「${file.name}」吗？删除后无法恢复。`, '删除文件', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  try {
    await deleteFile(file.id)
    ElMessage.success('已删除')
    load()
  } catch (err) {
    ElMessage.error(err.message || '删除失败')
  }
}

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return '-'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

function formatTime(value) {
  if (!value) return '-'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

// 暂停时 axios 抛的是 CanceledError，要单独识别
function isCanceled(err) {
  return err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'AbortError'
}

async function load() {
  loading.value = true
  try {
    files.value = await listFiles()
  } catch (err) {
    ElMessage.error(err.message || '获取文件列表失败')
  } finally {
    loading.value = false
  }
}
load()

function startDownload(file) {
  const existing = tasks.value.find((t) => t.id === file.id)
  if (existing) {
    if (existing.status === '失败') {
      // 失败的任务允许重来，先把旧的本地记录清掉
      tasks.value = tasks.value.filter((t) => t.id !== file.id)
      parts.delete(file.id)
    } else {
      return ElMessage.info(`${file.name} 已在下载任务中`)
    }
  }
  if (!file.size) return ElMessage.warning('该文件大小未知，无法分段下载')

  const task = reactive({
    id: file.id,
    name: file.name,
    size: file.size,
    received: 0,
    progress: 0,
    status: '下载中',
    expectedSha256: normalizeDigest(file.fileSha256)
  })
  parts.set(file.id, [])
  tasks.value.push(task)
  runTask(task)
}

async function runTask(task) {
  const controller = new AbortController()
  controllers.set(task.id, controller)
  task.status = '下载中'

  const list = parts.get(task.id) || []
  parts.set(task.id, list)

  try {
    // 按 Range 逐段下载：暂停后 received 不变，继续时从这里接着下
    while (task.received < task.size) {
      const start = task.received
      const end = Math.min(start + DOWNLOAD_CHUNK - 1, task.size - 1)
      const { blob, status, sha256 } = await downloadRange(task.id, start, end, controller.signal)
      // 带了 Range 却不是 206，说明服务端没按范围返回，拼接会出错
      if (start > 0 && status !== 206) throw new Error('服务端未按 Range 返回，无法续传')

      /*
       * 服务端在每个下载响应头中都返回整文件 SHA-256。
       * 列表已有的摘要与响应头不一致时立即失败，防止缓存旧文件信息后错误拼接。
       */
      const responseSha256 = normalizeDigest(sha256)
      if (responseSha256) {
        if (task.expectedSha256 && task.expectedSha256 !== responseSha256) {
          throw new Error('文件列表摘要与下载响应不一致')
        }
        task.expectedSha256 = responseSha256
      }

      list.push(blob)
      task.received += blob.size
      task.progress = Math.min(100, Math.round((task.received / task.size) * 100))
    }

    if (task.received !== task.size) {
      throw new Error('下载字节数与文件大小不一致')
    }
    if (!task.expectedSha256) {
      throw new Error('服务端未提供 SHA-256，无法完成完整性校验')
    }

    const completeBlob = new Blob(list)
    if (completeBlob.size !== task.size) {
      throw new Error('重组后的文件大小不正确')
    }

    // 所有分段下载完、保存到本地之前，必须先核对完整文件 SHA-256。
    task.status = '校验中'
    const actualSha256 = await calcBlobSha256(completeBlob)
    if (normalizeDigest(actualSha256) !== task.expectedSha256) {
      throw new Error('文件 SHA-256 校验失败，下载内容可能已损坏')
    }

    saveBlob(task, completeBlob)
    task.progress = 100
    task.status = '完成'
  } catch (err) {
    if (isCanceled(err)) {
      task.status = '已暂停'
    } else {
      task.status = '失败'
      ElMessage.error(err.message || '下载失败')
    }
  } finally {
    controllers.delete(task.id)
  }
}

function pause(task) {
  controllers.get(task.id)?.abort()
}

function resume(task) {
  if (task.status !== '已暂停') return
  runTask(task)
}

function saveBlob(task, blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = task.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// 批量下载：列表里的文件全部加入任务
function startAll() {
  files.value.forEach(startDownload)
}

// 删除本地任务记录，不影响服务端文件
function removeTask(task) {
  controllers.get(task.id)?.abort()
  controllers.delete(task.id)
  parts.delete(task.id)
  tasks.value = tasks.value.filter((t) => t.id !== task.id)
}
</script>

<template>
  <PageContainer
    title="我的文件"
    subtitle="只显示你上传的文件；支持分段下载、暂停后继续，也可以删除。"
    :loading="loading"
    skeleton="table"
    :skeleton-rows="5"
  >
    <template #actions>
      <el-button :loading="loading" @click="load">刷新列表</el-button>
      <el-button type="primary" @click="startAll">批量下载全部</el-button>
      <router-link to="/files/upload"><el-button>去上传</el-button></router-link>
    </template>

    <div class="panel" style="margin-bottom: 16px">
      <el-table
        :data="files"
        v-loading="loading"
        empty-text="还没有文件，点右上角「去上传」传一个吧"
      >
        <el-table-column prop="name" label="文件名" />
        <el-table-column label="大小" width="120">
          <template #default="{ row }">{{ formatSize(row.size) }}</template>
        </el-table-column>
        <el-table-column label="上传时间" width="200">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="190">
          <template #default="{ row }">
            <el-button size="small" type="primary" @click="startDownload(row)">下载</el-button>
            <el-button size="small" type="danger" plain @click="removeFile(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <div class="panel">
      <h3>下载任务</h3>
      <el-table :data="tasks" empty-text="还没有下载任务">
        <el-table-column prop="name" label="文件名" />
        <el-table-column label="进度" width="300">
          <template #default="{ row }">
            <el-progress
              :percentage="row.progress"
              :status="row.status === '完成' ? 'success' : ''"
            />
            <span style="color: #999; font-size: 12px">
              {{ formatSize(row.received) }} / {{ formatSize(row.size) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="100" />
        <el-table-column label="操作" width="220">
          <template #default="{ row }">
            <el-button v-if="row.status === '下载中'" size="small" @click="pause(row)">暂停</el-button>
            <el-button
              v-if="row.status === '已暂停'"
              size="small"
              type="primary"
              @click="resume(row)"
            >
              继续
            </el-button>
            <el-button size="small" type="danger" plain @click="removeTask(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
  </PageContainer>
</template>

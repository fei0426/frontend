<script setup>
import { ref, computed } from 'vue'
import PageContainer from '../components/PageContainer.vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { initUpload, uploadChunk, mergeUpload, uploadSmall } from '../api/file'
import { calcBlobDigests } from '../utils/fileDigest'

const CHUNK_SIZE = 5 * 1024 * 1024 // 建议分片大小 5MB，实际切分以 init 返回的 chunkSize 为准
const CONCURRENCY = 3 // 同时上传 3 片
const MAX_RETRY = 2 // 单个分片失败自动重试 2 次
// 与后端 application.yml 中的限制保持一致，在选文件阶段就拦截超限请求
const MAX_BIG_FILE_BYTES = 512 * 1024 * 1024
const MAX_SMALL_FILE_BYTES = 50 * 1024 * 1024
const MAX_SMALL_FILE_COUNT = 20

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return '-'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

/* ---------- 大文件分片上传 ---------- */
const bigFile = ref(null)
const bigFileInput = ref(null)
const hashing = ref(false)
const digestPercent = ref(0)
const fileMd5 = ref('')
const fileSha256 = ref('')
const uploading = ref(false)
const fileProgress = ref(0)
const chunkTotal = ref(0)
const chunkDone = ref(0)
const failedChunks = ref([])
const mergeResult = ref(null)

const chunkBytes = new Map() // 每个分片已上传的字节数，进度按真实字节累计
let uploadId = ''
let uploadChunkSize = CHUNK_SIZE
let chunks = [] // 按服务端 chunkSize 切好的分片
let hashToken = 0 // 换文件时让上一次的 MD5 计算失效

function resetBig() {
  bigFile.value = null
  if (bigFileInput.value) bigFileInput.value.value = ''
  fileProgress.value = 0
  chunkTotal.value = 0
  chunkDone.value = 0
  failedChunks.value = []
  chunkBytes.clear()
  mergeResult.value = null
  uploadId = ''
  chunks = []
  fileMd5.value = ''
  fileSha256.value = ''
  digestPercent.value = 0
}

async function pickBig(e) {
  const file = e.target.files[0] || null
  resetBig()
  if (!file) return
  if (file.size <= 0) {
    ElMessage.error('文件内容为空，无法上传')
    return
  }
  if (file.size > MAX_BIG_FILE_BYTES) {
    ElMessage.error(`当前文件 ${formatSize(file.size)}，大文件上传单个文件不能超过 512 MB`)
    return
  }
  bigFile.value = file

  const token = ++hashToken
  hashing.value = true
  try {
    // 一次读取同时得到 MD5 和 SHA-256，两个摘要都交给服务端二次核对。
    const digest = await calcBlobDigests(file, (p) => {
      if (token === hashToken) digestPercent.value = Math.round(p * 100)
    })
    if (token !== hashToken) return
    fileMd5.value = digest.md5
    fileSha256.value = digest.sha256
    digestPercent.value = 100
  } catch (err) {
    if (token === hashToken) ElMessage.error(err.message || '文件摘要计算失败')
  } finally {
    if (token === hashToken) hashing.value = false
  }
}

function refreshProgress() {
  if (!bigFile.value || !bigFile.value.size) return
  let sum = 0
  chunkBytes.forEach((v) => (sum += v))
  fileProgress.value = Math.min(100, Math.round((sum / bigFile.value.size) * 100))
}

async function startUpload() {
  if (!bigFile.value) return ElMessage.warning('请先选择文件')
  if (hashing.value) return ElMessage.warning('正在计算文件摘要，请稍候')
  if (!fileMd5.value || !fileSha256.value) return ElMessage.warning('文件摘要尚未就绪')

  const file = bigFile.value
  if (file.size > MAX_BIG_FILE_BYTES) {
    return ElMessage.error('大文件上传单个文件不能超过 512 MB')
  }
  // 一个分片就能装下的文件走小文件批量接口，字段名同样是 files
  if (file.size <= CHUNK_SIZE) return uploadBigAsSmall(file)

  uploading.value = true
  failedChunks.value = []
  chunkBytes.clear()
  chunkDone.value = 0
  fileProgress.value = 0
  mergeResult.value = null

  try {
    const init = await initUpload({
      fileName: file.name,
      fileSize: file.size,
      fileMd5: fileMd5.value,
      fileSha256: fileSha256.value,
      chunkSize: CHUNK_SIZE,
      totalChunks: Math.ceil(file.size / CHUNK_SIZE)
    })
    uploadId = init.uploadId
    uploadChunkSize = init.chunkSize || CHUNK_SIZE

    // 必须按服务端返回的 chunkSize 切分
    chunks = []
    for (let i = 0; i * uploadChunkSize < file.size; i++) {
      chunks.push(file.slice(i * uploadChunkSize, Math.min((i + 1) * uploadChunkSize, file.size)))
    }
    chunkTotal.value = chunks.length

    // 断点续传：服务端已有的分片直接记为已上传，跳过
    const exist = new Set(init.uploadedChunks || [])
    exist.forEach((i) => {
      if (chunks[i]) {
        chunkBytes.set(i, chunks[i].size)
        chunkDone.value++
      }
    })
    refreshProgress()
    if (exist.size) ElMessage.info(`服务端已有 ${exist.size} 个分片，自动跳过`)

    if (init.completed) return doMerge()

    const pending = chunks
      .map((blob, index) => ({ blob, index }))
      .filter((item) => !exist.has(item.index))
    await runPool(pending)

    if (failedChunks.value.length) {
      uploading.value = false
      return ElMessage.error(`${failedChunks.value.length} 个分片上传失败，可点击“重传失败分片”`)
    }
    await doMerge()
  } catch (err) {
    uploading.value = false
    ElMessage.error(err.message || '上传失败')
  }
}

// 小文件批量接口只发一次请求，进度用请求整体进度
async function uploadBigAsSmall(file) {
  uploading.value = true
  fileProgress.value = 0
  try {
    const res = await uploadSmall({
      files: [file],
      checksums: [
        {
          fileName: file.name,
          fileMd5: fileMd5.value,
          fileSha256: fileSha256.value
        }
      ],
      onProgress: (p) => (fileProgress.value = Math.round(p * 100))
    })
    const item = (res.files && res.files[0]) || {}
    if (!item.success) throw new Error(item.message || '上传失败')
    mergeResult.value = {
      fileName: item.fileName || file.name,
      fileSize: item.fileSize || file.size,
      storageBackend: item.storageBackend,
      storageKey: item.storageKey,
      fileUrl: item.fileUrl,
      fileSha256: item.fileSha256
    }
    fileProgress.value = 100
    ElMessage.success('上传成功，已保存到"我的文件"')
  } catch (err) {
    ElMessage.error(err.message || '上传失败')
  } finally {
    uploading.value = false
  }
}

async function runPool(tasks) {
  let cursor = 0
  const worker = async () => {
    while (cursor < tasks.length) await sendChunk(tasks[cursor++])
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
}

async function sendChunk({ blob, index }, attempt = 0) {
  try {
    // 每个分片单独计算 MD5、SHA-256；服务端会再次计算并比对。
    const { md5: chunkMd5, sha256: chunkSha256 } = await calcBlobDigests(blob)
    chunkBytes.set(index, 0)
    await uploadChunk({
      uploadId,
      index,
      chunkMd5,
      chunkSha256,
      blob,
      onProgress: (p) => {
        chunkBytes.set(index, Math.round(blob.size * p))
        refreshProgress()
      }
    })
    chunkBytes.set(index, blob.size)
    chunkDone.value++
    refreshProgress()
  } catch (err) {
    chunkBytes.set(index, 0)
    refreshProgress()
    // 409 表示服务端判定分片损坏，直接记入失败列表，交给“重传失败分片”
    if (err.response?.status === 409) {
      failedChunks.value.push(index)
      ElMessage.error(err.response?.data?.message || `第 ${index} 片校验失败`)
      return
    }
    if (attempt < MAX_RETRY) return sendChunk({ blob, index }, attempt + 1)
    failedChunks.value.push(index)
  }
}

async function retransmitFailedChunks() {
  const list = [...new Set(failedChunks.value)].filter((index) => chunks[index])
  failedChunks.value = []
  list.forEach((index) => {
    // 合并阶段发现坏片时，该分片此前已计入完成数，重传前先撤回计数
    if (chunkBytes.get(index) === chunks[index].size) chunkDone.value--
    chunkBytes.set(index, 0)
  })
  refreshProgress()
  await runPool(list.map((index) => ({ blob: chunks[index], index })))
  return failedChunks.value.length === 0
}

// 只重传失败的那几片，成功的不再重复上传
async function retransmit() {
  if (!uploadId || uploading.value || !failedChunks.value.length) return
  uploading.value = true
  if (!(await retransmitFailedChunks())) {
    uploading.value = false
    return ElMessage.error('仍有分片上传失败，请再试一次')
  }
  await doMerge()
}

async function doMerge() {
  await doMergeSync()
}

// 同步合并；服务端合并校验发现坏片时，只重传对应分片后重新合并
async function doMergeSync() {
  let mergeRetries = 0
  try {
    while (true) {
      try {
        const res = await mergeUpload({ uploadId })
        mergeResult.value = {
          fileName: res.fileName,
          fileSize: res.fileSize,
          storageBackend: res.storageBackend,
          storageKey: res.storageKey,
          fileUrl: res.fileUrl,
          fileSha256: res.fileSha256
        }
        failedChunks.value = []
        fileProgress.value = 100
        ElMessage.success('上传成功，已保存到"我的文件"')
        return
      } catch (err) {
        const responseChunks = err.response?.data?.data?.failedChunks
        const mergeFailedChunks =
          err.response?.status === 409 && Array.isArray(responseChunks)
            ? [...new Set(responseChunks)].filter((index) => Number.isInteger(index) && chunks[index])
            : []

        if (!mergeFailedChunks.length) {
          ElMessage.error(err.response?.data?.message || err.message || '合并失败')
          return
        }

        failedChunks.value = mergeFailedChunks
        if (mergeRetries >= MAX_RETRY) {
          ElMessage.error('合并后仍检测到坏片，可点击“重传失败分片”手动重试')
          return
        }

        mergeRetries++
        ElMessage.warning(
          `合并校验发现 ${mergeFailedChunks.length} 个坏片，自动重传（${mergeRetries}/${MAX_RETRY}）`
        )
        if (!(await retransmitFailedChunks())) {
          ElMessage.error('坏片重传失败，可点击“重传失败分片”手动重试')
          return
        }
      }
    }
  } finally {
    uploading.value = false
  }
}

/* ---------- 小文件批量上传 ---------- */
const smallFiles = ref([])
const smallLoading = ref(false)
const smallProgress = ref(0)
const smallResults = ref([])

function pickSmall(e) {
  const selected = Array.from(e.target.files || [])
  smallProgress.value = 0
  if (!selected.length) {
    smallFiles.value = []
    smallResults.value = []
    return
  }

  const tooLarge = selected.filter((file) => file.size > MAX_SMALL_FILE_BYTES)
  if (selected.length > MAX_SMALL_FILE_COUNT) {
    smallFiles.value = []
    smallResults.value = selected.map((f) => ({
      name: f.name,
      size: f.size,
      status: '校验失败',
      message: `单批最多选择 ${MAX_SMALL_FILE_COUNT} 个文件`,
      storageKey: ''
    }))
    e.target.value = ''
    ElMessage.error(`小文件批量上传一次最多选择 ${MAX_SMALL_FILE_COUNT} 个文件`)
    return
  }

  if (tooLarge.length) {
    smallFiles.value = []
    smallResults.value = selected.map((f) => ({
      name: f.name,
      size: f.size,
      status: f.size > MAX_SMALL_FILE_BYTES ? '校验失败' : '待上传',
      message: f.size > MAX_SMALL_FILE_BYTES
        ? '超过小文件 50 MB 限制，请移除后重新选择'
        : '请移除超限文件后重新选择',
      storageKey: ''
    }))
    e.target.value = ''
    ElMessage.error(`小文件批量上传单个文件不能超过 50 MB，当前有 ${tooLarge.length} 个文件超限`)
    return
  }

  smallFiles.value = selected
  smallResults.value = selected.map((f) => ({
    name: f.name,
    size: f.size,
    status: '待上传',
    message: '',
    storageKey: ''
  }))
}

async function startSmall() {
  if (!smallFiles.value.length) return ElMessage.warning('请先选择文件')
  if (smallFiles.value.length > MAX_SMALL_FILE_COUNT) {
    return ElMessage.error(`小文件批量上传一次最多选择 ${MAX_SMALL_FILE_COUNT} 个文件`)
  }
  const oversized = smallFiles.value.find((file) => file.size > MAX_SMALL_FILE_BYTES)
  if (oversized) {
    return ElMessage.error(`${oversized.name} 超过小文件 50 MB 限制`)
  }
  const list = smallFiles.value.slice()

  smallLoading.value = true
  smallProgress.value = 0
  smallResults.value = list.map((f) => ({
    name: f.name,
    size: f.size,
    status: '上传中',
    message: '',
    storageKey: ''
  }))

  try {
    /*
     * 小文件按顺序计算摘要，进度前 50% 表示摘要计算阶段、后 50% 表示上传阶段。
     * checksums 与 files 保持相同下标，后端逐个校验，单个摘要错误不会拖累其他文件。
     */
    const totalBytes = list.reduce((sum, file) => sum + file.size, 0)
    let hashedBytes = 0
    const checksums = []
    for (const file of list) {
      const digest = await calcBlobDigests(file, (p) => {
        const current = hashedBytes + file.size * p
        smallProgress.value = totalBytes
          ? Math.round((current / totalBytes) * 50)
          : 25
      })
      checksums.push({
        fileName: file.name,
        fileMd5: digest.md5,
        fileSha256: digest.sha256
      })
      hashedBytes += file.size
    }
    smallProgress.value = 50

    const res = await uploadSmall({
      files: list,
      checksums,
      onProgress: (p) => (smallProgress.value = 50 + Math.round(p * 50))
    })
    const items = res.files || []
    smallResults.value = list.map((f, i) => {
      const item = items[i] || {}
      return {
        name: item.fileName || f.name,
        size: item.fileSize ?? f.size,
        status: item.success ? '成功' : '失败',
        message: item.message || '',
        storageKey: item.storageKey || ''
      }
    })
    smallProgress.value = 100
    const failed = res.failureCount || 0
    if (failed) ElMessage.warning(`批量上传完成，${failed} 个文件失败`)
    else ElMessage.success(`批量上传完成，共 ${res.successCount || list.length} 个文件`)
  } catch (err) {
    smallResults.value.forEach((item) => {
      item.status = '失败'
      item.message = err.message || '上传失败'
    })
    ElMessage.error(err.message || '批量上传失败')
  } finally {
    smallLoading.value = false
  }
}
</script>

<template>
  <PageContainer :loading="loading" skeleton="table">
    <div class="page-head">
      <div>
        <h2 class="page-title">上传到我的文件</h2>
        <p class="page-desc">上传后文件会出现在"我的文件"里，可随时下载或删除；大文件自动分片，支持断点续传。</p>
      </div>
    </div>

    <!-- 大文件 -->
    <div class="panel" style="margin-bottom: 16px">
      <h3>大文件分片上传</h3>
      <div v-if="!mergeResult">
        <input ref="bigFileInput" type="file" :disabled="uploading" @change="pickBig" />
        <p style="margin: 6px 0 0; color: #999; font-size: 13px">
          单个文件最大 512 MB，超过 5 MB 自动分片上传
        </p>
        <p v-if="bigFile" style="margin: 8px 0; color: #666">
          {{ bigFile.name }} · {{ formatSize(bigFile.size) }} · 分
          {{ chunkTotal || Math.ceil(bigFile.size / CHUNK_SIZE) }} 片
        </p>
        <p v-if="bigFile && hashing" style="margin: 8px 0; color: #409eff">
          正在计算 MD5 与 SHA-256… {{ digestPercent }}%
        </p>
        <p v-else-if="fileMd5" style="margin: 8px 0; color: #999; font-size: 13px">
          MD5：{{ fileMd5 }}
        </p>
        <p
          v-if="!hashing && fileSha256"
          style="margin: 8px 0; color: #999; font-size: 13px; word-break: break-all"
        >
          SHA-256：{{ fileSha256 }}
        </p>
        <el-progress :percentage="fileProgress" :stroke-width="18" />
        <p style="color: #999; font-size: 13px">
          已传分片 {{ chunkDone }} / {{ chunkTotal }}，失败 {{ failedChunks.length }} 片
        </p>

        <el-button
          type="primary"
          :loading="uploading"
          :disabled="!bigFile || hashing || !fileMd5"
          @click="startUpload"
        >
          开始上传
        </el-button>
        <el-button v-if="failedChunks.length" type="warning" :loading="uploading" @click="retransmit">
          重传失败分片
        </el-button>
      </div>

      <div v-else style="margin-top: 12px">
        <el-alert
          title="上传完成，文件已保存到“我的文件”"
          type="success"
          :closable="false"
          show-icon
          style="margin-bottom: 12px"
        />
        <div style="color: #666; font-size: 13px">
          <p style="margin: 4px 0">文件名：{{ mergeResult.fileName }}</p>
          <p style="margin: 4px 0">文件大小：{{ formatSize(mergeResult.fileSize) }}</p>
          <p style="margin: 4px 0">storageKey：{{ mergeResult.storageKey }}</p>
          <p v-if="mergeResult.fileSha256" style="margin: 4px 0; word-break: break-all">
            SHA-256：{{ mergeResult.fileSha256 }}
          </p>
          <p v-if="mergeResult.storageBackend" style="margin: 4px 0">
            存储后端：{{ mergeResult.storageBackend }}
          </p>
          <p v-if="mergeResult.fileUrl" style="margin: 4px 0">访问地址：{{ mergeResult.fileUrl }}</p>
        </div>
        <div style="margin-top: 12px">
          <el-button type="primary" @click="resetBig">继续上传</el-button>
          <router-link to="/files/download"><el-button>查看我的文件</el-button></router-link>
        </div>
      </div>
    </div>

    <!-- 小文件 -->
    <div class="panel">
      <h3>小文件批量上传</h3>
      <input type="file" multiple :disabled="smallLoading" @change="pickSmall" />
      <p style="margin: 6px 0 0; color: #999; font-size: 13px">
        单文件不超过 50 MB，单批最多 20 个文件
      </p>
      <el-button
        type="primary"
        style="margin-top: 8px"
        :disabled="!smallFiles.length"
        :loading="smallLoading"
        @click="startSmall"
      >
        批量上传
      </el-button>
      <el-progress
        v-if="smallLoading"
        :percentage="smallProgress"
        style="margin-top: 12px"
        stroke-width="18"
      />
      <el-table :data="smallResults" style="margin-top: 12px" empty-text="还没有选择文件">
        <el-table-column prop="name" label="文件名" />
        <el-table-column label="大小" width="120">
          <template #default="{ row }">{{ formatSize(row.size) }}</template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="100" />
        <el-table-column prop="message" label="说明" />
        <el-table-column prop="storageKey" label="storageKey" width="220" show-overflow-tooltip />
      </el-table>
    </div>
  </PageContainer>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import PageContainer from '../components/PageContainer.vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { ElMessageBox } from 'element-plus/es/components/message-box/index'
import { completeTodo, createTodo, listTodos, removeTodo } from '../api/todo'

/**
 * 我的待办。
 * 新建时后端会把「到期提醒」投进 RabbitMQ 的延迟队列，
 * 到点后由消费者改状态并通过 WebSocket 推送提醒，这里只负责展示与操作。
 */
const loading = ref(false)
const todos = ref([])
const showDone = ref(false)
const dialogVisible = ref(false)
const submitting = ref(false)

const form = ref({ title: '', content: '', dueTime: '' })

const pending = computed(() => todos.value.filter((item) => item.status !== 2))
const done = computed(() => todos.value.filter((item) => item.status === 2))

const summary = computed(() => ({
  total: pending.value.length,
  overdue: todos.value.filter((item) => item.overdue).length,
  done: done.value.length
}))

const statusType = { 0: 'primary', 1: 'warning', 2: 'success' }

async function load() {
  loading.value = true
  try {
    todos.value = await listTodos(true)
  } catch (err) {
    ElMessage.error(err.message || '待办加载失败')
  } finally {
    loading.value = false
  }
}

function openDialog() {
  form.value = { title: '', content: '', dueTime: '' }
  dialogVisible.value = true
}

async function submit() {
  if (!form.value.title.trim()) {
    ElMessage.warning('请填写待办内容')
    return
  }
  if (!form.value.dueTime) {
    ElMessage.warning('请选择到期时间')
    return
  }
  submitting.value = true
  try {
    await createTodo({
      title: form.value.title.trim(),
      content: form.value.content.trim(),
      // el-date-picker 的值是 "YYYY-MM-DDTHH:mm:ss"，与后端 LocalDateTime 的 ISO 格式一致
      dueTime: form.value.dueTime
    })
    ElMessage.success('已创建，到点会通过延迟队列提醒你')
    dialogVisible.value = false
    await load()
  } catch (err) {
    ElMessage.error(err.message || '创建失败')
  } finally {
    submitting.value = false
  }
}

async function handleComplete(row) {
  try {
    await completeTodo(row.id)
    ElMessage.success('已完成')
    await load()
  } catch (err) {
    ElMessage.error(err.message || '操作失败')
  }
}

async function handleRemove(row) {
  try {
    await ElMessageBox.confirm(`确定删除「${row.title}」吗？`, '删除确认', { type: 'warning' })
  } catch {
    return
  }
  try {
    await removeTodo(row.id)
    ElMessage.success('已删除')
    await load()
  } catch (err) {
    ElMessage.error(err.message || '删除失败')
  }
}

function rowClass({ row }) {
  return row.overdue ? 'row-overdue' : ''
}

onMounted(load)
</script>

<template>
  <PageContainer>
    <div class="page-head">
      <div>
        <h2 class="page-title">我的待办</h2>
        <p class="page-desc">
          到期提醒由 RabbitMQ 延迟队列（TTL 时间桶 + 死信转投）负责，不扫表也不轮询。
        </p>
      </div>
      <el-button type="primary" @click="openDialog">新建待办</el-button>
    </div>

    <div class="todo-stats">
      <div class="stat">
        <span class="stat-num">{{ summary.total }}</span>
        <span class="stat-label">进行中</span>
      </div>
      <div class="stat">
        <span class="stat-num warn">{{ summary.overdue }}</span>
        <span class="stat-label">已逾期</span>
      </div>
      <div class="stat">
        <span class="stat-num ok">{{ summary.done }}</span>
        <span class="stat-label">已完成</span>
      </div>
    </div>

    <div class="panel">
      <div class="panel-bar">
        <span class="panel-title">待办清单</span>
        <div class="panel-actions">
          <el-switch v-model="showDone" active-text="显示已完成" />
          <el-button text @click="load">刷新</el-button>
        </div>
      </div>

      <el-empty v-if="!todos.length" description="还没有待办，点右上角新建一条试试" />

      <el-table
        v-else
        v-loading="loading"
        :data="showDone ? todos : pending"
        :row-class-name="rowClass"
        border
      >
        <el-table-column prop="title" label="待办" min-width="200" show-overflow-tooltip />
        <el-table-column prop="content" label="备注" min-width="180" show-overflow-tooltip />
        <el-table-column prop="dueTime" label="到期时间" width="180">
          <template #default="{ row }">
            <span :class="{ 'due-overdue': row.overdue }">{{ row.dueTime }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="110">
          <template #default="{ row }">
            <el-tag :type="statusType[row.status] || 'info'" size="small" effect="light">
              {{ row.overdue ? '已逾期' : row.statusText }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="remindTime" label="提醒时间" width="180">
          <template #default="{ row }">{{ row.remindTime || '-' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="150" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="row.status !== 2"
              link
              type="primary"
              @click="handleComplete(row)"
            >
              完成
            </el-button>
            <el-button link type="danger" @click="handleRemove(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog v-model="dialogVisible" title="新建待办" width="480px">
      <el-form label-width="88px">
        <el-form-item label="待办内容" required>
          <el-input v-model="form.title" maxlength="128" show-word-limit placeholder="例如：晚上 8 点前交实验报告" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.content" type="textarea" :rows="3" maxlength="500" show-word-limit />
        </el-form-item>
        <el-form-item label="到期时间" required>
          <el-date-picker
            v-model="form.dueTime"
            type="datetime"
            value-format="YYYY-MM-DDTHH:mm:ss"
            placeholder="选一个时间，到点会提醒你"
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit">创建</el-button>
      </template>
    </el-dialog>
  </PageContainer>
</template>

<style scoped>
.todo-stats {
  display: grid;
  grid-template-columns: repeat(3, 120px);
  gap: 12px;
  margin-bottom: 14px;
}

.stat {
  background: var(--el-fill-color-blank);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.stat-num {
  font-size: 22px;
  font-weight: 700;
  color: var(--el-color-primary);
}

.stat-num.warn { color: var(--el-color-warning); }
.stat-num.ok { color: var(--el-color-success); }

.stat-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.panel-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.panel-title {
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.panel-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.due-overdue {
  color: var(--el-color-danger);
  font-weight: 600;
}

:deep(.row-overdue) {
  background: var(--el-color-danger-light-9);
}
</style>

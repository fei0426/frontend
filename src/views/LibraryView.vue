<script setup>
import { computed, onMounted, ref } from 'vue'
import { Search, Star, StarFilled } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { ElMessageBox } from 'element-plus/es/components/message-box/index'
import PageContainer from '../components/PageContainer.vue'
import {
  borrowBook,
  getRecommendations,
  listBooks,
  listCurrentLoans,
  listLoanHistory,
  recordBehavior,
  renewLoan,
  returnLoan
} from '../api/library'

const activeTab = ref('search')
const keyword = ref('')
const books = ref([])
const loans = ref([])
const history = ref([])
const recommend = ref([])
const recommendStrategy = ref('')
const loading = ref(false)
const borrowingBookId = ref(null)
const loanActionId = ref(null)

const result = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return books.value
  return books.value.filter((book) =>
    [book.title, book.author, book.isbn, book.category, book.location]
      .some((value) => String(value || '').toLowerCase().includes(kw))
  )
})

const dueSoon = computed(() =>
  loans.value.filter((loan) => !loan.overdue && daysLeft(loan.dueAt) <= 7)
)

onMounted(loadAll)

async function loadAll() {
  loading.value = true
  try {
    const [bookData, loanData, historyData, recommendation] = await Promise.all([
      listBooks(),
      listCurrentLoans(),
      listLoanHistory(),
      getRecommendations(6)
    ])
    books.value = bookData
    loans.value = loanData
    history.value = historyData
    recommend.value = recommendation?.books || []
    recommendStrategy.value = recommendation?.strategy || ''
  } catch {
    // 统一错误提示由 request 拦截器处理
  } finally {
    loading.value = false
  }
}

function daysLeft(dueAt) {
  if (!dueAt) return 0
  const diff = new Date(`${dueAt}T23:59:59`).getTime() - Date.now()
  return Math.ceil(diff / 86400000)
}

async function handleBorrow(book) {
  if (book.borrowed || book.available <= 0) return
  try {
    await ElMessageBox.confirm(
      `确认借阅《${book.title}》吗？借期 30 天。`,
      '借阅确认',
      { type: 'info', confirmButtonText: '确认借阅' }
    )
  } catch {
    return
  }
  borrowingBookId.value = book.id
  try {
    await borrowBook(book.id)
    await loadAll()
    activeTab.value = 'loans'
    ElMessage.success('借阅成功，可借数量与当前借阅已更新')
  } finally {
    borrowingBookId.value = null
  }
}

async function handleRenew(row) {
  loanActionId.value = row.id
  try {
    await renewLoan(row.id)
    await loadAll()
    ElMessage.success(`《${row.title}》已续借 30 天`)
  } finally {
    loanActionId.value = null
  }
}

async function handleReturn(row) {
  try {
    await ElMessageBox.confirm(
      `确认归还《${row.title}》吗？归还后会进入借阅历史。`,
      '归还确认',
      { type: 'warning', confirmButtonText: '确认归还' }
    )
  } catch {
    return
  }
  loanActionId.value = row.id
  try {
    await returnLoan(row.id)
    await loadAll()
    activeTab.value = 'history'
    ElMessage.success('归还成功，当前借阅和借阅历史已同步')
  } finally {
    loanActionId.value = null
  }
}

async function toggleLike(book) {
  try {
    const source = recommend.value.some((item) => item.id === book.id) ? 'recommend' : 'list'
    const response = await recordBehavior(book.id, 'like', { source })
    syncBookState(book.id, {
      liked: response.liked,
      likeCount: response.likeCount
    })
    const recommendation = await getRecommendations(6)
    recommend.value = recommendation?.books || []
    recommendStrategy.value = recommendation?.strategy || ''
  } catch {
    // 统一错误提示由 request 拦截器处理
  }
}

async function openBook(book) {
  keyword.value = book.title
  activeTab.value = 'search'
  try {
    const source = recommend.value.some((item) => item.id === book.id) ? 'recommend' : 'list'
    const response = await recordBehavior(book.id, 'click', { source })
    syncBookState(book.id, { clickCount: response.clickCount })
  } catch {
    // 浏览统计失败不影响馆藏操作
  }
}

function syncBookState(bookId, patch) {
  for (const collection of [books.value, recommend.value]) {
    const book = collection.find((item) => item.id === bookId)
    if (book) Object.assign(book, patch)
  }
}
</script>

<template>
  <PageContainer>
    <div class="page-head">
      <div>
        <h2 class="page-title">图书馆</h2>
        <p class="page-desc">
          检索馆藏、查看借阅状态与到期时间。系统会记录你的浏览与点赞，用于生成个性化推荐。
        </p>
      </div>
    </div>

    <el-alert
      v-if="dueSoon.length"
      class="due-alert"
      type="warning"
      :closable="false"
      show-icon
      :title="`有 ${dueSoon.length} 本图书即将到期，请及时归还或续借`"
    />

    <section v-if="recommend.length" class="panel recommend-panel">
      <div class="recommend-head">
        <div>
          <h3>为你推荐</h3>
          <p>{{ recommendStrategy }}</p>
        </div>
        <span class="recommend-count">基于全馆 {{ books.length }} 本馆藏与你的浏览、点赞记录</span>
      </div>

      <div class="rec-grid">
        <article
          v-for="item in recommend"
          :key="item.id"
          class="rec-card"
          role="button"
          tabindex="0"
          @click="openBook(item)"
          @keydown.enter.prevent="openBook(item)"
        >
          <div class="rec-top">
            <span class="rec-category">{{ item.category }}</span>
            <el-button
              class="rec-like"
              link
              :icon="item.liked ? StarFilled : Star"
              @click.stop="toggleLike(item)"
            >
              {{ item.likeCount }}
            </el-button>
          </div>
          <h4>{{ item.title }}</h4>
          <p class="rec-author">{{ item.author }}</p>
          <p class="rec-reason">{{ item.reason }}</p>
          <p class="rec-stock">
            {{ item.available > 0 ? `可借 ${item.available} / ${item.total}` : '已全部借出' }}
          </p>
        </article>
      </div>
    </section>

    <div v-loading="loading" class="panel">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="馆藏检索" name="search">
          <div class="toolbar">
            <el-input
              v-model="keyword"
              :prefix-icon="Search"
              placeholder="搜索书名、作者、ISBN 或分类"
              clearable
              style="width: 320px"
            />
            <span v-if="loading" class="muted">加载中…</span>
          </div>

          <el-empty v-if="!result.length" description="没有找到匹配的图书" />

          <el-table v-else :data="result" border>
            <el-table-column label="书名" min-width="200">
              <template #default="{ row }">
                <el-button link type="primary" @click="openBook(row)">{{ row.title }}</el-button>
              </template>
            </el-table-column>
            <el-table-column prop="author" label="作者" width="170" />
            <el-table-column prop="category" label="分类" width="100" />
            <el-table-column prop="location" label="馆藏位置" width="150" />
            <el-table-column prop="total" label="馆藏总数" width="95" align="center" />
            <el-table-column label="可借数量" width="95" align="center">
              <template #default="{ row }">
                <span :class="row.available > 0 ? 'available-count' : 'unavailable-count'">
                  {{ row.available }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="可借状态" width="110">
              <template #default="{ row }">
                <el-tag :type="row.available > 0 ? 'success' : 'info'" size="small" effect="plain">
                  {{ row.available > 0 ? '可借阅' : '已全部借出' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="点赞" width="90" align="center">
              <template #default="{ row }">
                <el-button link :icon="row.liked ? StarFilled : Star" @click="toggleLike(row)">
                  {{ row.likeCount }}
                </el-button>
              </template>
            </el-table-column>
            <el-table-column label="借阅操作" width="120" align="center">
              <template #default="{ row }">
                <el-button
                  v-if="row.borrowed"
                  size="small"
                  disabled
                >
                  已借阅
                </el-button>
                <el-button
                  v-else
                  type="primary"
                  size="small"
                  :disabled="row.available <= 0"
                  :loading="borrowingBookId === row.id"
                  @click="handleBorrow(row)"
                >
                  {{ row.available > 0 ? '借阅' : '暂无库存' }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="当前借阅" name="loans" lazy>
          <el-table :data="loans" border empty-text="当前没有借阅中的图书">
            <el-table-column prop="title" label="书名" min-width="200" />
            <el-table-column prop="loanNo" label="借阅编号" width="190" />
            <el-table-column prop="borrowAt" label="借出日期" width="130" />
            <el-table-column label="应还日期" width="180">
              <template #default="{ row }">
                {{ row.dueAt }}
                <el-tag v-if="row.overdue" type="danger" size="small" effect="plain">已逾期</el-tag>
                <el-tag
                  v-else-if="daysLeft(row.dueAt) <= 7"
                  type="warning"
                  size="small"
                  effect="plain"
                >
                  {{ daysLeft(row.dueAt) }} 天后到期
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="statusName" label="状态" width="100" />
            <el-table-column label="操作" width="170">
              <template #default="{ row }">
                <el-button
                  v-if="row.renewable"
                  link
                  type="primary"
                  :loading="loanActionId === row.id"
                  @click="handleRenew(row)"
                >
                  续借
                </el-button>
                <el-button
                  link
                  type="danger"
                  :loading="loanActionId === row.id"
                  @click="handleReturn(row)"
                >
                  归还
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="借阅历史" name="history" lazy>
          <el-table :data="history" border empty-text="暂无借阅历史">
            <el-table-column prop="loanNo" label="借阅编号" width="190" />
            <el-table-column prop="title" label="书名" min-width="200" />
            <el-table-column prop="borrowAt" label="借出日期" width="130" />
            <el-table-column prop="returnAt" label="归还日期" width="130" />
            <el-table-column prop="statusName" label="状态" width="100" />
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </div>
  </PageContainer>
</template>

<style scoped>
.due-alert {
  margin-bottom: 16px;
  border: 1px solid #ead8b8;
  background: var(--sp-amber-soft);
}

.recommend-panel {
  margin-bottom: 16px;
  padding: 18px 22px 20px;
}

.recommend-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
}

.recommend-head h3 {
  margin: 0 0 4px;
  color: var(--sp-ink);
  font-size: 16px;
  font-weight: 650;
}

.recommend-head p {
  margin: 0;
  color: var(--sp-muted);
  font-size: 12px;
}

.recommend-count {
  color: var(--sp-muted);
  font-size: 12px;
}

.rec-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
}

.rec-card {
  padding: 14px 16px 12px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-control);
  background: var(--sp-surface);
  cursor: pointer;
  transition:
    border-color 160ms ease,
    box-shadow 160ms ease;
}

.rec-card:hover {
  border-color: var(--sp-primary);
  box-shadow: 0 6px 18px rgba(20, 70, 50, 0.08);
}

.rec-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.rec-category {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--sp-sage);
  color: var(--sp-primary-strong);
  font-size: 11px;
  font-weight: 600;
}

.rec-card h4 {
  margin: 0 0 4px;
  color: var(--sp-ink);
  font-size: 14px;
  font-weight: 650;
  line-height: 1.4;
}

.rec-author {
  margin: 0 0 8px;
  color: var(--sp-muted);
  font-size: 12px;
}

.rec-reason {
  margin: 0 0 10px;
  color: var(--sp-primary-strong);
  font-size: 11px;
  line-height: 1.5;
}

.rec-stock {
  margin: 0;
  color: var(--sp-muted);
  font-size: 11px;
}

.panel {
  padding: 18px 22px 22px;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 18px;
}

.el-table {
  margin-top: 2px;
}

.available-count {
  color: var(--sp-primary);
  font-size: 15px;
  font-weight: 700;
}

.unavailable-count {
  color: var(--sp-muted);
  font-size: 15px;
  font-weight: 600;
}
</style>

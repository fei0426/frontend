<script setup>
import { computed, onMounted, ref } from 'vue'
import PageContainer from '../components/PageContainer.vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { Search, Star, StarFilled } from '@element-plus/icons-vue'
import { getRecommendations, listBooks, recordBehavior } from '../api/library'

const activeTab = ref('search')
const keyword = ref('')
const books = ref([])
const recommend = ref([])
const recommendStrategy = ref('')
const loading = ref(false)
const fallback = ref(false)

// 接口不可用时的兜底示例数据，保证页面仍可浏览
const fallbackBooks = [
  { id: 0, isbn: '9787115428028', title: '数据结构与算法分析', author: 'Mark Allen Weiss', category: '计算机', location: '工学馆 3 排 A 架', total: 5, available: 2, likeCount: 0, clickCount: 0, liked: false },
  { id: 0, isbn: '9787111213826', title: '深入理解计算机系统', author: 'Randal E. Bryant', category: '计算机', location: '工学馆 4 排 B 架', total: 4, available: 1, likeCount: 0, clickCount: 0, liked: false },
  { id: 0, isbn: '9787506365437', title: '活着', author: '余华', category: '文学', location: '文学馆 1 排 C 架', total: 6, available: 0, likeCount: 0, clickCount: 0, liked: false },
  { id: 0, isbn: '9787115546081', title: '图解 HTTP', author: '上野宣', category: '计算机', location: '工学馆 5 排 A 架', total: 3, available: 3, likeCount: 0, clickCount: 0, liked: false }
]

// 借阅数据来自图书馆业务系统，当前仍为示例数据
const loans = ref([
  { id: 'L20260923', title: '深入理解计算机系统', borrowAt: '2026-09-23', dueAt: '2026-10-23', renewable: true, overdue: false },
  { id: 'L20260910', title: '数据结构与算法分析', borrowAt: '2026-09-10', dueAt: '2026-10-10', renewable: false, overdue: true }
])

const history = [
  { id: 'L20260601', title: '计算机网络：自顶向下方法', borrowAt: '2026-06-01', returnAt: '2026-06-25' },
  { id: 'L20260412', title: '算法导论', borrowAt: '2026-04-12', returnAt: '2026-05-08' }
]

const result = computed(() => {
  const kw = keyword.value.trim()
  if (!kw) return books.value
  return books.value.filter(
    (b) =>
      b.title.includes(kw) ||
      b.author.includes(kw) ||
      b.isbn.includes(kw) ||
      b.category.includes(kw)
  )
})

const dueSoon = computed(() =>
  loans.value.filter((l) => !l.overdue && daysLeft(l.dueAt) <= 7)
)

onMounted(async () => {
  loading.value = true
  try {
    books.value = await listBooks()
    await refreshRecommend()
  } catch {
    fallback.value = true
    books.value = fallbackBooks
    ElMessage.warning('图书馆接口未连通，当前展示本地示例数据')
  } finally {
    loading.value = false
  }
})

/** 重新拉取推荐：点赞/取消点赞后立即生效，排行榜随行为变化 */
async function refreshRecommend() {
  const rec = await getRecommendations(6)
  recommend.value = rec?.books || []
  recommendStrategy.value = rec?.strategy || ''
}

function daysLeft(dueAt) {
  const diff = new Date(dueAt).getTime() - Date.now()
  return Math.ceil(diff / 86400000)
}

/** 点赞/取消点赞：后端按 userId + bookId 做开关，返回最新状态与总数 */
async function toggleLike(book) {
  if (fallback.value || !book.id) {
    ElMessage.info('示例数据不支持点赞')
    return
  }
  try {
    // 埋点：点赞来源取决于这本书出现在推荐位还是检索结果里
    const source = recommend.value.some((item) => item.id === book.id) ? 'recommend' : 'list'
    const res = await recordBehavior(book.id, 'like', { source })
    syncBookState(book.id, { liked: res.liked, likeCount: res.likeCount })
    // status=QUEUED 说明投票已进消息队列，落库是异步的，这里按乐观值渲染
    await refreshRecommend()
  } catch {
    // 错误提示由 request 拦截器统一处理
  }
}

/** 记录一次点击浏览，用于推荐算法；同一本书 10 分钟内后端只计一次 */
async function openBook(book) {
  keyword.value = book.title
  activeTab.value = 'search'
  if (fallback.value || !book.id) return
  try {
    const source = recommend.value.some((item) => item.id === book.id) ? 'recommend' : 'list'
    await recordBehavior(book.id, 'click', { source })
    book.clickCount = (book.clickCount || 0) + 1
  } catch {
    // 忽略点击上报失败，不影响检索
  }
}

/** 同一本书在检索列表与推荐区是两份对象，点赞后要同步两处 */
function syncBookState(bookId, patch) {
  for (const item of books.value) {
    if (item.id === bookId) Object.assign(item, patch)
  }
  for (const item of recommend.value) {
    if (item.id === bookId) Object.assign(item, patch)
  }
}

function handleRenew(row) {
  ElMessage.success(`《${row.title}》已续借 30 天`)
  row.dueAt = '2026-11-22'
  row.renewable = false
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

    <div class="panel">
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
            <el-table-column label="可借状态" width="140">
              <template #default="{ row }">
                <el-tag :type="row.available > 0 ? 'success' : 'info'" size="small" effect="plain">
                  {{ row.available > 0 ? `可借 ${row.available} / ${row.total}` : '已全部借出' }}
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
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="当前借阅" name="loans" lazy>
          <el-table :data="loans" border>
            <el-table-column prop="title" label="书名" min-width="200" />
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
            <el-table-column label="操作" width="110">
              <template #default="{ row }">
                <el-button v-if="row.renewable" link type="primary" @click="handleRenew(row)">
                  续借
                </el-button>
                <span v-else class="muted">不可续借</span>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="借阅历史" name="history" lazy>
          <el-table :data="history" border>
            <el-table-column prop="id" label="借阅编号" width="160" />
            <el-table-column prop="title" label="书名" min-width="200" />
            <el-table-column prop="borrowAt" label="借出日期" width="130" />
            <el-table-column prop="returnAt" label="归还日期" width="130" />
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
</style>

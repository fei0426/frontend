<script setup>
import { computed, defineAsyncComponent, onMounted, ref } from 'vue'
import { Refresh, Search } from '@element-plus/icons-vue'
import PageContainer from '../components/PageContainer.vue'
import {
  getAvailableClassrooms,
  getWeeklyTimetable
} from '../api/schedule'

/**
 * 日期选择器和下拉框延迟加载。
 *
 * <p>周课表和教室查询使用 Element Plus 的局部组件，按需加载样式可以避免
 * 这些控件进入首屏关键路径；当前页面只保留这两个 Tab，交互更直接。</p>
 */
const RoomDatePicker = defineAsyncComponent(async () => {
  await import('element-plus/es/components/date-picker/style/css')
  return (await import('element-plus/es/components/date-picker/index')).ElDatePicker
})
const RoomSelect = defineAsyncComponent(async () => {
  await import('element-plus/es/components/select/style/css')
  return (await import('element-plus/es/components/select/index')).ElSelect
})

/** 默认打开周课表 Tab，考试安排和每日课程已经从页面移除。 */
const activeTab = ref('week')
const semester = '2026-2027-1'
const week = ref(8)
const weekOptions = Array.from({ length: 20 }, (_, index) => index + 1)

/** 周课表按 5 个工作日展示，weekDay 与后端 campus_schedule.week_day 对齐。 */
const weekdays = [
  { label: '周一', value: 1 },
  { label: '周二', value: 2 },
  { label: '周三', value: 3 },
  { label: '周四', value: 4 },
  { label: '周五', value: 5 }
]

/**
 * 将 1~8 节合并成 4 个大节展示。
 * start/end 会同时用于匹配课程和教室查询接口的 periodStart/periodEnd。
 */
const periodOptions = [
  { label: '第 1-2 节', start: 1, end: 2 },
  { label: '第 3-4 节', start: 3, end: 4 },
  { label: '第 5-6 节', start: 5, end: 6 },
  { label: '第 7-8 节', start: 7, end: 8 }
]

const timetableCourses = ref([])
const timetableLoading = ref(false)
const timetableError = ref('')

/**
 * 把后端返回的一维课程列表转换成表格需要的「节次行 × 星期列」结构。
 *
 * <p>课程以起始节次和结束节次描述，只要与某个大节存在重叠，就显示在
 * 对应格子中；没有课程的格子保留 null，前端显示破折号。</p>
 */
const timetableRows = computed(() =>
  periodOptions.map((period) => ({
    period: period.label,
    cells: weekdays.map((day) => {
      return timetableCourses.value.find((course) => {
        return course.weekDay === day.value
          && course.periodStart <= period.end
          && course.periodEnd >= period.start
      }) || null
    })
  }))
)

async function loadTimetable() {
  timetableLoading.value = true
  timetableError.value = ''
  try {
    const data = await getWeeklyTimetable({
      semester,
      week: week.value
    })
    timetableCourses.value = data?.courses || []
  } catch (error) {
    timetableCourses.value = []
    timetableError.value = error?.message || '周课表加载失败，请稍后重试'
  } finally {
    timetableLoading.value = false
  }
}

/** 教室查询条件；默认日期和节次与演示数据保持一致。 */
const roomQuery = ref({
  building: '',
  day: '2026-10-15',
  period: '5-6'
})
const roomResult = ref([])
const roomLoading = ref(false)
const roomSearched = ref(false)
const roomError = ref('')

async function searchRoom() {
  if (!roomQuery.value.day) {
    roomError.value = '请选择查询日期'
    return
  }

  const [periodStart, periodEnd] = roomQuery.value.period
    .split('-')
    .map((item) => Number(item))
  if (!periodStart || !periodEnd || periodStart > periodEnd) {
    roomError.value = '请选择正确的节次'
    return
  }

  roomLoading.value = true
  roomError.value = ''
  roomSearched.value = true
  try {
    const data = await getAvailableClassrooms({
      building: roomQuery.value.building.trim(),
      date: roomQuery.value.day,
      periodStart,
      periodEnd
    })
    roomResult.value = data || []
  } catch (error) {
    roomResult.value = []
    roomError.value = error?.message || '教室查询失败，请稍后重试'
  } finally {
    roomLoading.value = false
  }
}

onMounted(loadTimetable)
</script>

<template>
  <PageContainer>
    <div class="page-head">
      <div>
        <h2 class="page-title">日程课表</h2>
        <p class="page-desc">周课表和教室占用数据来自教务系统，调课后会及时更新。</p>
      </div>
    </div>

    <div class="panel">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="周课表" name="week">
          <div class="toolbar">
            <span class="toolbar-label">学期：{{ semester }}</span>
            <span class="toolbar-label">周次</span>
            <RoomSelect
              v-model="week"
              style="width: 110px"
              @change="loadTimetable"
            >
              <el-option
                v-for="item in weekOptions"
                :key="item"
                :label="`第 ${item} 周`"
                :value="item"
              />
            </RoomSelect>
            <el-button :icon="Refresh" @click="loadTimetable">刷新</el-button>
          </div>

          <el-alert
            v-if="timetableError"
            :title="timetableError"
            type="error"
            show-icon
            :closable="false"
            class="query-alert"
          />

          <el-empty
            v-else-if="!timetableLoading && timetableCourses.length === 0"
            description="该周暂无课程安排"
          />

          <el-table
            v-else
            v-loading="timetableLoading"
            :data="timetableRows"
            border
            class="timetable"
          >
            <el-table-column prop="period" label="节次" width="110" />
            <el-table-column
              v-for="(day, index) in weekdays"
              :key="day.value"
              :label="day.label"
              min-width="150"
            >
              <template #default="{ row }">
                <div v-if="row.cells[index]" class="slot">
                  <div class="slot-name">{{ row.cells[index].courseName }}</div>
                  <div class="muted">
                    {{ row.cells[index].teacher }} · {{ row.cells[index].classroom }}
                  </div>
                  <div v-if="row.cells[index].adjustInfo" class="slot-adjust">
                    {{ row.cells[index].adjustInfo }}
                  </div>
                </div>
                <span v-else class="muted">—</span>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="教室查询" name="room" lazy>
          <div class="toolbar">
            <el-input
              v-model="roomQuery.building"
              placeholder="教学楼，如：第一教学楼"
              clearable
              style="width: 220px"
            />
            <RoomDatePicker
              v-model="roomQuery.day"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="日期"
            />
            <RoomSelect v-model="roomQuery.period" style="width: 150px">
              <el-option
                v-for="item in periodOptions"
                :key="item.label"
                :label="item.label"
                :value="`${item.start}-${item.end}`"
              />
            </RoomSelect>
            <el-button type="primary" :icon="Search" @click="searchRoom">查询</el-button>
          </div>

          <el-alert
            v-if="roomError"
            :title="roomError"
            type="error"
            show-icon
            :closable="false"
            class="query-alert"
          />

          <el-empty
            v-else-if="!roomSearched"
            description="点击查询查看教室占用情况"
          />

          <el-empty
            v-else-if="!roomLoading && roomResult.length === 0"
            description="该条件下没有教室"
          />

          <el-table
            v-else
            v-loading="roomLoading"
            :data="roomResult"
            border
          >
            <el-table-column prop="roomNo" label="教室" width="110" />
            <el-table-column prop="building" label="教学楼" min-width="150" />
            <el-table-column prop="floorNo" label="楼层" width="80" />
            <el-table-column prop="capacity" label="容量" width="100" />
            <el-table-column prop="roomTypeName" label="类型" width="130" />
            <el-table-column label="状态" width="110">
              <template #default="{ row }">
                <el-tag
                  :type="row.available ? 'success' : 'info'"
                  size="small"
                  effect="plain"
                >
                  {{ row.statusText || (row.available ? '空闲' : '已占用') }}
                </el-tag>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </div>
  </PageContainer>
</template>

<style scoped>
.page-head,
.panel {
  max-width: 1480px;
  margin-inline: auto;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.toolbar-label {
  color: var(--sp-ink-soft, #6b7280);
  font-size: 13px;
}

.query-alert {
  margin-bottom: 12px;
}

.timetable :deep(td) {
  height: 82px;
}

.slot {
  padding: 8px 9px;
  border: 1px solid #cfe0d6;
  border-radius: 7px;
  background: var(--sp-sage);
  color: var(--sp-primary-strong);
}

.slot-name {
  color: var(--sp-primary-strong);
  font-size: 13px;
  font-weight: 650;
}

.slot .muted {
  margin-top: 3px;
  color: #628071;
  font-size: 11px;
}

.slot-adjust {
  margin-top: 4px;
  color: #9a6700;
  font-size: 11px;
}
</style>

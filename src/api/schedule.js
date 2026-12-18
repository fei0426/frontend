import request from './request'

/**
 * 解析统一响应结构。
 * 后端成功时返回 code=1，失败时由 request 拦截器负责弹出错误信息。
 */
function unwrap(response) {
  if (!response || response.code !== 1) {
    throw new Error(response?.message || '请求失败')
  }
  return response.data
}

/**
 * 查询当前登录用户的周课表。
 *
 * <p>semester 和 week 会作为 Redis 查询 Key 的业务条件：
 * 用户 ID 由后端从登录状态中读取，不传 userId，避免前端伪造他人课表。</p>
 */
export async function getWeeklyTimetable({ semester, week } = {}) {
  const params = {}
  if (semester) params.semester = semester
  if (week !== undefined && week !== null) params.week = week

  const response = await request.get('/schedule/weekly', { params })
  return unwrap(response)
}

/**
 * 查询指定教学楼、日期和节次的教室占用状态。
 *
 * <p>前端使用「第 5-6 节」这样的展示文本，调用本接口前会转换成
 * periodStart=5、periodEnd=6，后端再按节次区间重叠规则判断是否占用。</p>
 */
export async function getAvailableClassrooms({
  building,
  date,
  periodStart,
  periodEnd
} = {}) {
  const params = {
    periodStart,
    periodEnd
  }
  if (building) params.building = building
  if (date) params.date = date

  const response = await request.get('/schedule/classrooms/available', { params })
  return unwrap(response)
}

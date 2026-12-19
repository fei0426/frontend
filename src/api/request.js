import axios from 'axios'
import { toast as ElMessage } from '../utils/toast'
import { getCsrfToken } from '../utils/security'

/**
 * 全局唯一的请求实例。
 * 所有接口都走这里，token 注入、401、403 的处理只需要在这一个文件里维护。
 */
const request = axios.create({
  baseURL: '/api',
  timeout: 10000,
  // 一卡通 CSRF 使用 Cookie + Header 双层校验，跨域部署时也需要携带 Cookie。
  withCredentials: true
})

// 请求拦截：自动带上登录令牌
request.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('rbac_token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    const method = String(config.method || 'get').toUpperCase()
    // 一卡通写接口由后端校验 CSRF Cookie 和 Header；其他写接口携带该头也不影响。
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      const csrfToken = getCsrfToken()
      if (csrfToken) {
        config.headers['X-CSRF-Token'] = csrfToken
      }
    }
    return config
  },
  (error) => Promise.reject(error)
)

// 响应拦截：统一处理登录失效和越权
request.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const status = error.response?.status
    // silent:true 的请求（如 AI 匹配轮询）失败时不弹全局提示，由调用方自己降级
    const silent = error.config?.silent
    if (silent && status !== 401) {
      return Promise.reject(error)
    }

    const isLoginRequest = error.config?.url?.includes('/auth/login')

    if (status === 401 && isLoginRequest) {
      // 登录接口的 401 表示用户名/密码错误，交给登录页提示，不清除已有会话
      ElMessage.error(error.response?.data?.message || '用户名或密码错误')
    } else if (status === 401) {
      ElMessage.error('登录已过期，请重新登录')
      localStorage.removeItem('rbac_token')
      localStorage.removeItem('rbac_mock_user')
      // 这里不用 router 是为了避免循环依赖，hash 路由直接改地址即可
      window.location.hash = '#/login'
    } else if (status === 403) {
      // 最关键的一条：前端把按钮藏了，用户绕过界面直接调接口时，后端应该返回 403
      ElMessage.error(error.response?.data?.message || '没有操作权限（后端已拦截）')
    } else {
      // 后端把字段级校验信息放在 data.fieldErrors 里，优先展示，避免只看到笼统的“参数校验失败”
      const fieldErrors = error.response?.data?.data?.fieldErrors
      ElMessage.error(
        fieldErrors?.[0]?.message || error.response?.data?.message || error.message || '请求失败'
      )
    }

    return Promise.reject(error)
  }
)

export default request

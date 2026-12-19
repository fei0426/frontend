/**
 * 前端安全相关小工具。
 *
 * CSRF Cookie 由后端下发，前端只负责读取并放入请求头；
 * 不要在这里保存任何加密私钥、模型 API Key 或数据库密码。
 */

/** 读取指定名称的浏览器 Cookie。 */
export function getCookie(name) {
  if (typeof document === 'undefined' || !document.cookie) return ''
  const prefix = `${name}=`
  const target = document.cookie
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(prefix))
  if (!target) return ''
  return decodeURIComponent(target.slice(prefix.length))
}

/** 读取后端下发的 CSRF Token，供一卡通等高风险写接口使用。 */
export function getCsrfToken() {
  return getCookie('studypal_csrf')
}

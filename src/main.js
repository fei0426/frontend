import { createApp } from 'vue'
import { createPinia } from 'pinia'

// Element Plus 组件由 unplugin-vue-components 按需自动引入。
// 说明：ElMessage / ElMessageBox 的样式已移到 layout/BasicLayout.vue，
// 登录页首屏因此不再下载 Element Plus 的基础样式。

import App from './App.vue'
import router from './router'
import { permission } from './directives/permission'
import './assets/main.css'

const app = createApp(App)

// 顺序有讲究：先装 Pinia，路由守卫里才能用到 store
app.use(createPinia())
app.use(router)

// 注册按钮级权限指令 v-permission
app.directive('permission', permission)

/**
 * 视口自适应缩放。
 * 主布局最小宽度是 1180px（assets/main.css），窗口比它窄时页面会横向溢出、
 * 左侧内容被裁掉，看起来像"字特别大"。这里按视口宽度等比例缩放整页，
 * 保证笔记本小屏 / 非 100% 系统缩放下也能完整显示（浏览器缩放保持 100%）。
 */
function fitLayoutScale() {
  const BASE_WIDTH = 1180
  const scale = Math.min(1, window.innerWidth / BASE_WIDTH)
  const applied = scale >= 0.999 ? 1 : Math.max(scale, 0.7)
  document.documentElement.style.zoom = applied >= 0.999 ? '' : String(applied)
}

fitLayoutScale()
window.addEventListener('resize', fitLayoutScale)

app.mount('#app')

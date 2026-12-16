import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'happy-dom',
    globals: true,
    include: ['src/**/*.test.js'],
    // 路由守卫测试会真的懒加载页面组件（如 ProfileView.vue），首次转换较慢，
    // 默认 5 秒容易超时，这里放宽到 30 秒。
    testTimeout: 30000,
    hookTimeout: 30000,
    // element-plus 装在 node_modules 里，默认由 Node 直接加载；它内部 import 了 .css 文件
    // （如 theme-chalk/el-message.css），Node 不认 .css，会报 "Unknown file extension .css"。
    // 把它交给 Vite 处理，CSS 就会被安全忽略。
    server: {
      deps: {
        inline: [/element-plus/]
      }
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
      all: false,
      include: ['src/**/*.{js,vue}'],
      exclude: ['src/**/*.test.js']
    }
  }
})

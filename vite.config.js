import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'

// CDN 配置说明：
//   VITE_CDN_BASE  - 静态资源 CDN 域名（如 https://cdn.example.com/）
//                    留空表示不使用独立 CDN 域名，静态资源和页面同域
//                    自建 Nginx CDN（同域）不需要配置此项
//   VITE_FILES_BASE - 用户上传文件的 CDN 路径前缀（默认 /files）
//                     对应 Nginx CDN 配置里的 /files/ location

/**
 * 把 index.html（登录页入口）引用的 CSS 内联进 HTML。
 *
 * 登录页首屏显示的是 index.html 里内联的骨架，如果主样式表还要单独发一个请求，
 * FCP 就会被推迟一个 RTT。把这份关键 CSS 内联后，首屏不再有阻塞渲染的样式请求。
 */
function inlineEntryCss() {
  return {
    name: 'inline-entry-css',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const htmlAsset = bundle['index.html']
      if (!htmlAsset) return
      htmlAsset.source = String(htmlAsset.source).replace(
        /<link rel="stylesheet"[^>]*href="([^"]+\.css)"[^>]*>/g,
        (tag, href) => {
          const file = href.replace(/^\//, '').split('?')[0]
          const cssAsset = bundle[file]
          if (!cssAsset) return tag
          const css = String(cssAsset.source).replace(/<\/style/gi, '<\\/style')
          return `<style>${css}</style>`
        }
      )
    }
  }
}

export default defineConfig(({ mode }) => {
  // 读取环境变量（VITE_ 开头的会暴露给前端代码）
  const env = loadEnv(mode, process.cwd(), '')
  const cdnBase = env.VITE_CDN_BASE || ''
  const filesBase = env.VITE_FILES_BASE || '/files'

  return {
    plugins: [
      vue(),
      // Element Plus 按需引入：模板里用到的组件/指令自动导入，样式跟着组件走
      Components({ resolvers: [ElementPlusResolver()] }),
      inlineEntryCss()
    ],
    // 静态资源 CDN 前缀：配置后构建产物的资源引用会加上 CDN 域名
    // 自建 Nginx CDN（同域部署）不需要配置，保持默认空即可
    base: cdnBase,
    define: {
      // 把文件 CDN 路径暴露给前端运行时使用
      __FILES_BASE__: JSON.stringify(filesBase)
    },
    server: {
      port: 5173,
      host: true,
      strictPort: true,
      proxy: {
        '/api': {
          target: 'http://localhost:10086',
          changeOrigin: true,
          // 失物招领实时聊天走 WebSocket：/api/ws/lostfound-chat
          ws: true
        },
        // 后端上传文件返回 /uploads/... 相对路径，开发环境同样代理到后端，
        // 否则浏览器会向 Vite 的 5173 端口请求并得到 404。
        '/uploads': {
          target: 'http://localhost:10086',
          changeOrigin: true
        },
        // CDN 文件路径代理：开发环境模拟 CDN /files/ → MinIO
        // 生产环境由 Nginx CDN 层直接处理，不经过后端
        '/files': {
          target: env.VITE_MINIO_ENDPOINT || 'http://localhost:9000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/files/, '')
        }
      }
    },
    // 多页面入口：index.html 主应用 / campus.html 校区数据插件 / sso-callback.html 统一身份认证回调
    build: {
      rollupOptions: {
        input: {
          main: fileURLToPath(new URL('./index.html', import.meta.url)),
          campus: fileURLToPath(new URL('./campus.html', import.meta.url)),
          ssoCallback: fileURLToPath(new URL('./sso-callback.html', import.meta.url)),
        },
        output: {
          // ECharts（含依赖 zrender）单独成 chunk：
          // 只被数据大屏使用，拆出来既不拖累主包首屏，也能在升级图表库时保留主包缓存
          manualChunks: (id) =>
            id.includes('node_modules/echarts') || id.includes('node_modules/zrender')
              ? 'echarts'
              : undefined
        }
      }
    }
  }
})

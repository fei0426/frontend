#!/usr/bin/env node
/**
 * 首屏性能预算回归检查
 *
 * 用法：npm run check:perf
 * 作用：构建产物一旦超出预算（例如有人又把 Element Plus 全量引入首屏、
 *      或把页面改回静态 import），立即失败，阻止带病提交。
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const DIST = 'dist'
const KB = 1024

/** 预算：基于当前优化后的实测值上浮约 15%，留出正常波动空间 */
const BUDGET = {
  htmlRaw: 32 * KB, // 首屏 HTML（含内联关键 CSS）
  htmlGzip: 10 * KB,
  preloadCount: 3, // 首屏预加载的 JS 文件数
  entryGzip: 85 * KB, // 首屏 JS 总 gzip（main + Vue 运行时，实测约 75KB）
  firstScreenGzip: 95 * KB, // HTML + 首屏 JS 总 gzip
  singleChunkWarnRaw: 200 * KB, // 单个懒加载 chunk 过大（告警）
  tinyChunkWarnCount: 60, // 碎片化 chunk 数量（告警）
}

const fmt = (n) => `${(n / KB).toFixed(1)} KB`
const gz = (buf) => gzipSync(buf, { level: 9 }).length

const failures = []
const warnings = []
const rows = []

function check(label, actual, limit, unit, hard = true, detail = '') {
  const ok = actual <= limit
  const digits = unit === '个' ? 0 : 1
  rows.push({
    label,
    actual: `${actual.toFixed(digits)} ${unit}`,
    limit: `<= ${limit.toFixed(digits)} ${unit}`,
    ok,
    hard,
    detail,
  })
  if (!ok) {
    const line = `${label}：${actual.toFixed(digits)} ${unit}（预算 ${limit.toFixed(digits)} ${unit}）${detail ? ' - ' + detail : ''}`
    if (hard) failures.push(line)
    else warnings.push(line)
  }
}

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('未找到 dist/index.html，请先执行 npm run build')
  process.exit(1)
}

// ---------- 1. 首屏 HTML ----------
const htmlBuf = readFileSync(join(DIST, 'index.html'))
const htmlText = htmlBuf.toString('utf8')
check('首屏 HTML 原始体积', htmlBuf.length / KB, BUDGET.htmlRaw / KB, 'KB', true, '关键 CSS 应内联，而不是外链大 CSS')
check('首屏 HTML gzip', gz(htmlBuf) / KB, BUDGET.htmlGzip / KB, 'KB')

// ---------- 2. 首屏加载的 JS ----------
const preloads = [...htmlText.matchAll(/(?:href|src)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1])
const uniquePreloads = [...new Set(preloads)]
check('首屏预加载 JS 文件数', uniquePreloads.length, BUDGET.preloadCount, '个', true, '过多说明路由/组件又被静态引入')

let entryRaw = 0
let entryGzip = 0
const entryDetail = []
for (const p of uniquePreloads) {
  const file = join(DIST, p.replace(/^\//, ''))
  if (!existsSync(file)) continue
  const buf = readFileSync(file)
  entryRaw += buf.length
  entryGzip += gz(buf)
  entryDetail.push(`${p.split('/').pop()} ${fmt(buf.length)}`)
}

check(
  '首屏 JS 总 gzip',
  entryGzip / KB,
  BUDGET.entryGzip / KB,
  'KB',
  true,
  entryDetail.length ? `(${entryDetail.join(' + ')})` : '(无)'
)
check('首屏总传输 gzip', (gz(htmlBuf) + entryGzip) / KB, BUDGET.firstScreenGzip / KB, 'KB', true, 'HTML + 首屏 JS')

// 回归：首屏不允许出现 Element Plus 的依赖 chunk（登录页必须零 EP）
const epInEntry = uniquePreloads.some((p) => /element-plus|ep-|dayjs|el-/.test(p))
if (epInEntry) failures.push('首屏预加载了 Element Plus 相关 chunk，登录页应保持零组件库')

// ---------- 3. 懒加载 chunk 体检（告警级） ----------
const assetDir = join(DIST, 'assets')
const jsFiles = existsSync(assetDir)
  ? readdirSync(assetDir).filter((f) => f.endsWith('.js'))
  : []

let biggest = { name: '-', size: 0 }
let tinyCount = 0
let totalJs = 0
for (const f of jsFiles) {
  const size = statSync(join(assetDir, f)).size
  totalJs += size
  if (size > biggest.size) biggest = { name: f, size }
  if (size < 2 * KB) tinyCount += 1
}

if (biggest.size / KB > BUDGET.singleChunkWarnRaw / KB) {
  warnings.push(`单个 chunk 过大：${biggest.name} ${fmt(biggest.size)}（预算 ${fmt(BUDGET.singleChunkWarnRaw)}）`)
}
if (tinyCount > BUDGET.tinyChunkWarnCount) {
  warnings.push(`碎片化 chunk 过多：${tinyCount} 个小于 2KB（阈值 ${BUDGET.tinyChunkWarnCount}），会增加 4G 下的串行 RTT`)
}

// ---------- 4. 输出 ----------
console.log('\n=== 首屏性能预算检查 ===\n')
for (const r of rows) {
  const mark = r.ok ? 'PASS' : r.hard ? 'FAIL' : 'WARN'
  console.log(`[${mark}] ${r.label.padEnd(22)} ${r.actual.padStart(10)}   预算 ${r.limit}${r.detail ? '  ' + r.detail : ''}`)
}
console.log(`\n产物概览：JS 共 ${jsFiles.length} 个 / ${fmt(totalJs)}；最大 chunk ${biggest.name} ${fmt(biggest.size)}；<2KB 碎片 ${tinyCount} 个`)

if (warnings.length) {
  console.log('\n告警（不阻断）：')
  warnings.forEach((w) => console.log('  - ' + w))
}

if (failures.length) {
  console.log('\n超出预算（阻断）：')
  failures.forEach((f) => console.log('  - ' + f))
  console.log('\n性能预算未通过。若是刻意改动，请同步更新 scripts/perf-check.mjs 中的 BUDGET 并说明原因。\n')
  process.exit(1)
}

console.log('\n性能预算检查通过。\n')

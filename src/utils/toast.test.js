import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { toast } from './toast'

describe('toast 全局提示', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML = ''
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    ['success', '保存成功', '#16a34a'],
    ['error', '保存失败', '#dc2626'],
    ['warning', '请注意', '#d97706'],
    ['info', '提示信息', '#2563eb']
  ])('%s 类型会渲染对应颜色的提示条', (type, message, color) => {
    toast[type](message)
    const boxes = document.querySelectorAll('body > div')
    expect(boxes.length).toBe(1)
    expect(boxes[0].textContent).toBe(message)
    expect(boxes[0].getAttribute('style')).toContain(color)
  })

  it('空消息、null、undefined 都不渲染任何提示', () => {
    toast.success('')
    toast.error(null)
    toast.warning(undefined)
    expect(document.querySelectorAll('body > div').length).toBe(0)
  })

  it('提示在 2.2 秒后开始淡出，再过 0.22 秒从 DOM 移除', () => {
    toast.info('即将消失')
    expect(document.querySelectorAll('body > div').length).toBe(1)
    vi.advanceTimersByTime(2200)
    expect(document.querySelectorAll('body > div').length).toBe(1)
    vi.advanceTimersByTime(220)
    expect(document.querySelectorAll('body > div').length).toBe(0)
  })

  it('连续调用会渲染多条互不干扰的提示', () => {
    toast.success('第一条')
    toast.info('第二条')
    expect(document.querySelectorAll('body > div').length).toBe(2)
  })
})

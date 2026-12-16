import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { useTicker, TIMER_INTERVALS } from './useTicker'

/** 把 composable 挂进一个临时组件里，让 onMounted / onBeforeUnmount 能正常触发 */
function mountTicker(intervalSec, onTick) {
  let api
  const wrapper = mount(
    defineComponent({
      setup() {
        api = useTicker(intervalSec, onTick)
        return () => h('div')
      }
    })
  )
  return { wrapper, get api() { return api } }
}

describe('useTicker 定时器', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('TIMER_INTERVALS 提供 15 / 30 / 60 / 120 四档', () => {
    expect(TIMER_INTERVALS).toEqual([15, 30, 60, 120])
  })

  it('默认 30 秒：remaining 从 30 开始、active 为 true、runCount 为 0', () => {
    const { api } = mountTicker()
    expect(api.interval.value).toBe(30)
    expect(api.remaining.value).toBe(30)
    expect(api.active.value).toBe(true)
    expect(api.runCount.value).toBe(0)
  })

  it('每秒递减 1', () => {
    const { api } = mountTicker(5)
    vi.advanceTimersByTime(2000)
    expect(api.remaining.value).toBe(3)
  })

  it('倒计时走完触发一次 onTick：runCount +1、remaining 重置、记录时间', () => {
    const onTick = vi.fn()
    const { api } = mountTicker(3, onTick)
    vi.advanceTimersByTime(3000)
    expect(api.runCount.value).toBe(1)
    expect(onTick).toHaveBeenCalledTimes(1)
    expect(api.remaining.value).toBe(3)
    expect(api.lastRunAt.value).toBeInstanceOf(Date)
  })

  it('updateInterval 重置剩余时间，最小不低于 5 秒，非法值回退 30', () => {
    const { api } = mountTicker(30)
    api.updateInterval(60)
    expect(api.interval.value).toBe(60)
    expect(api.remaining.value).toBe(60)
    api.updateInterval(2)
    expect(api.interval.value).toBe(5)
    api.updateInterval(0)
    expect(api.interval.value).toBe(30)
    api.updateInterval('abc')
    expect(api.interval.value).toBe(30)
  })

  it('pause 后不再触发，resume 恢复倒计时', () => {
    const onTick = vi.fn()
    const { api } = mountTicker(2, onTick)
    api.pause()
    expect(api.active.value).toBe(false)
    vi.advanceTimersByTime(5000)
    expect(api.runCount.value).toBe(0)
    expect(onTick).not.toHaveBeenCalled()
    api.resume()
    expect(api.active.value).toBe(true)
    vi.advanceTimersByTime(2000)
    expect(api.runCount.value).toBe(1)
    expect(onTick).toHaveBeenCalledTimes(1)
  })

  it('triggerNow 手动触发：runCount +1 并调用 onTick', () => {
    const onTick = vi.fn()
    const { api } = mountTicker(30, onTick)
    api.triggerNow()
    expect(api.runCount.value).toBe(1)
    expect(onTick).toHaveBeenCalledTimes(1)
  })

  it('组件卸载后定时器被清理，不再触发回调', () => {
    const onTick = vi.fn()
    const { wrapper, api } = mountTicker(1, onTick)
    wrapper.unmount()
    vi.advanceTimersByTime(5000)
    expect(onTick).not.toHaveBeenCalled()
    expect(api.runCount.value).toBe(0)
  })
})

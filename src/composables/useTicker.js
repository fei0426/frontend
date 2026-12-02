import { onBeforeUnmount, onMounted, ref } from 'vue'

/** 服务事项板块可选的定时器间隔（秒） */
export const TIMER_INTERVALS = [15, 30, 60, 120]

/**
 * 轻量定时器：每秒递减倒计时，到点触发回调，可随时改间隔、暂停与恢复。
 *
 * <p>只负责调度，不依赖业务数据；服务事项板块用它做「列表自动刷新 + 办理时限重算」。
 */
export function useTicker(intervalSec = 30, onTick) {
  const interval = ref(intervalSec)
  const remaining = ref(intervalSec)
  const lastRunAt = ref(null)
  const runCount = ref(0)
  const active = ref(true)
  let handle = null

  function triggerNow() {
    lastRunAt.value = new Date()
    runCount.value += 1
    if (typeof onTick === 'function') onTick()
  }

  function loop() {
    if (!active.value) return
    remaining.value -= 1
    if (remaining.value <= 0) {
      remaining.value = interval.value
      triggerNow()
    }
  }

  function start() {
    stopTimer()
    remaining.value = interval.value
    handle = setInterval(loop, 1000)
  }

  function stopTimer() {
    if (handle) {
      clearInterval(handle)
      handle = null
    }
  }

  function updateInterval(sec) {
    interval.value = Math.max(5, Number(sec) || 30)
    remaining.value = interval.value
  }

  function pause() {
    active.value = false
    stopTimer()
  }

  function resume() {
    active.value = true
    start()
  }

  onMounted(() => {
    if (active.value) start()
  })

  onBeforeUnmount(stopTimer)

  return { interval, remaining, lastRunAt, runCount, active, triggerNow, updateInterval, pause, resume }
}

import { describe, expect, it } from 'vitest'
import { resolveMatchingStatus } from './lostMatch'

describe('AI 相似物品状态映射', () => {
  it('匹配完成但没有达标候选时进入正常空状态', () => {
    expect(resolveMatchingStatus('READY', [])).toBe('NO_MATCH')
  })

  it('匹配完成且存在候选时保持 READY', () => {
    expect(resolveMatchingStatus('READY', [{ matchId: 1 }])).toBe('READY')
  })

  it('保留后端的生成中与失败状态', () => {
    expect(resolveMatchingStatus('PENDING', [])).toBe('PENDING')
    expect(resolveMatchingStatus('FAILED', [])).toBe('FAILED')
  })

  it('旧接口没有状态字段时按是否有候选推断', () => {
    expect(resolveMatchingStatus(null, [])).toBeNull()
    expect(resolveMatchingStatus(null, [{ matchId: 1 }])).toBe('READY')
  })
})

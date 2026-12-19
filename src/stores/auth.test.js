import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useAuthStore } from './auth'

// 把真实的接口调用换成假的，测试不联网
vi.mock('../api/auth', () => ({
  loginApi: vi.fn(),
  getUserInfoApi: vi.fn()
}))
// logout 里会动态引入 lostChat，这里给个空实现避免拉进其它模块
vi.mock('./lostChat', () => ({
  useLostChatStore: () => ({ reset: vi.fn() })
}))

import { loginApi, getUserInfoApi } from '../api/auth'

/** 造一个 JWT：payload 里带未来的 exp，让 tokenIsUsable 判定为有效 */
function makeToken(expOffsetSec = 3600) {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + expOffsetSec }))
  return `${btoa('{}')}.${payload}.sig`
}
/** 造一个已过期的 JWT */
function expiredToken() {
  return `${btoa('{}')}.${btoa(JSON.stringify({ exp: 1 }))}.sig`
}

describe('auth 鉴权 store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('isLoggedIn 由 token 是否存在决定', () => {
    const store = useAuthStore()
    expect(store.isLoggedIn).toBe(false)
    store.token = 'x'
    expect(store.isLoggedIn).toBe(true)
  })

  it('hasPermission：空码放行、命中放行、未命中拒绝', () => {
    const store = useAuthStore()
    store.permissions = ['service:repair:approve']
    expect(store.hasPermission('')).toBe(true)
    expect(store.hasPermission('service:repair:approve')).toBe(true)
    expect(store.hasPermission('service:repair:delete')).toBe(false)
  })

  it('fetchUserInfo 写入用户字段并记住当前账号', async () => {
    getUserInfoApi.mockResolvedValue({ id: '1', username: 'u1', name: '张三', roles: ['学生'], permissions: ['a'] })
    const store = useAuthStore()
    store.token = makeToken()
    await store.fetchUserInfo()
    expect(store.id).toBe('1')
    expect(store.username).toBe('u1')
    expect(store.loaded).toBe(true)
    expect(store.accounts[0].id).toBe('1')
    expect(localStorage.getItem('studypal_saved_accounts')).toContain('"id":"1"')
  })

  it('rememberCurrentAccount 最多保留 3 个、最近排最前、同 id 去重', () => {
    const store = useAuthStore()
    store.token = makeToken()
    store.accounts = [
      { id: '1', token: makeToken() },
      { id: '2', token: makeToken() },
      { id: '3', token: makeToken() }
    ]
    store.id = '4'
    store.username = 'u4'
    store.rememberCurrentAccount()
    expect(store.accounts.map((a) => a.id)).toEqual(['4', '1', '2'])

    store.id = '2'
    store.rememberCurrentAccount()
    expect(store.accounts.map((a) => a.id)).toEqual(['2', '4', '1'])
    expect(store.accounts).toHaveLength(3)
  })

  it('token 无效（不是合法 JWT）时 rememberCurrentAccount 不记录', () => {
    const store = useAuthStore()
    store.token = 'not-a-jwt'
    store.id = '9'
    store.rememberCurrentAccount()
    expect(store.accounts).toHaveLength(0)
  })

  it('login 调接口写 token，并紧接着拉取用户信息', async () => {
    loginApi.mockResolvedValue({ token: makeToken() })
    getUserInfoApi.mockResolvedValue({ id: '1', username: 'u', name: 'n', roles: [], permissions: [] })
    const store = useAuthStore()
    await store.login({ username: 'u', password: 'p' })
    expect(store.token).toBeTruthy()
    expect(localStorage.getItem('rbac_token')).toBeTruthy()
    expect(loginApi).toHaveBeenCalledWith({ username: 'u', password: 'p' })
    expect(getUserInfoApi).toHaveBeenCalled()
  })

  it('switchAccount：目标账号不存在时抛错', async () => {
    const store = useAuthStore()
    await expect(store.switchAccount('999')).rejects.toThrow('账号信息不存在')
  })

  it('switchAccount：切到当前账号直接返回', async () => {
    const store = useAuthStore()
    store.id = '1'
    store.accounts = [{ id: '1', token: makeToken() }]
    const result = await store.switchAccount('1')
    expect(result.id).toBe('1')
  })

  it('switchAccount：过期账号被移除并抛错', async () => {
    const store = useAuthStore()
    store.accounts = [{ id: '2', token: expiredToken() }]
    await expect(store.switchAccount('2')).rejects.toThrow('登录已过期')
    expect(store.accounts).toHaveLength(0)
  })

  it('switchAccount：拉取用户信息失败时回滚到原账号', async () => {
    getUserInfoApi.mockRejectedValueOnce(new Error('network down'))
    const store = useAuthStore()
    store.id = '1'; store.token = makeToken(); store.username = 'old'; store.name = '老'; store.loaded = true
    store.permissions = ['old:perm']
    store.accounts = [{ id: '2', token: makeToken() }]
    await expect(store.switchAccount('2')).rejects.toThrow('network down')
    expect(store.id).toBe('1')
    expect(store.username).toBe('old')
    expect(store.name).toBe('老')
    expect(store.loaded).toBe(true)
    expect(store.permissions).toEqual(['old:perm'])
  })

  it('switchAccount 成功时更新为目标账号信息', async () => {
    getUserInfoApi.mockResolvedValue({ id: '2', username: 'u2', name: '新', roles: ['老师'], permissions: ['b'] })
    const store = useAuthStore()
    store.id = '1'; store.token = makeToken(); store.username = 'u1'
    store.accounts = [{ id: '2', token: makeToken() }]
    const result = await store.switchAccount('2')
    expect(result.id).toBe('2')
    expect(store.id).toBe('2')
    expect(store.username).toBe('u2')
    expect(store.loaded).toBe(true)
  })

  it('logout 清空状态并移除本地 token', () => {
    const store = useAuthStore()
    store.token = 'x'; store.id = '1'; store.username = 'u'; store.loaded = true
    localStorage.setItem('rbac_token', 'x')
    store.logout()
    expect(store.token).toBe('')
    expect(store.id).toBe('')
    expect(store.username).toBe('')
    expect(store.loaded).toBe(false)
    expect(localStorage.getItem('rbac_token')).toBeNull()
  })
})

import { describe, it, expect, beforeEach, vi } from 'vitest'

// 用一个可控的假 store 代替真实 auth store，覆盖守卫里用到的所有状态
const { auth } = vi.hoisted(() => ({
  auth: {
    isLoggedIn: true,
    loaded: true,
    hasPermission: vi.fn(() => true),
    fetchUserInfo: vi.fn().mockResolvedValue(undefined),
    // 模拟真实 logout：登出后 isLoggedIn 变 false，否则重定向到 /login 时又会被弹去 /profile
    logout: vi.fn(() => { auth.isLoggedIn = false })
  }
}))
vi.mock('../stores/auth', () => ({ useAuthStore: () => auth }))

import router from './index'

describe('router 全局前置守卫', () => {
  beforeEach(() => {
    auth.isLoggedIn = true
    auth.loaded = true
    auth.hasPermission.mockReturnValue(true)
    auth.fetchUserInfo.mockReset()
    auth.fetchUserInfo.mockResolvedValue(undefined)
    auth.logout.mockReset()
    auth.logout.mockImplementation(() => { auth.isLoggedIn = false })
  })

  it('已登录用户访问 /login 会被重定向到 /profile', async () => {
    auth.isLoggedIn = true
    await router.push('/login')
    expect(router.currentRoute.value.path).toBe('/profile')
  })

  it('未登录用户访问 /login 放行', async () => {
    auth.isLoggedIn = false
    await router.push('/login')
    expect(router.currentRoute.value.path).toBe('/login')
  })

  it('未登录访问受保护页面跳 /login，并带上 redirect 参数', async () => {
    auth.isLoggedIn = false
    await router.push('/home')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/home')
  })

  it('/qr-confirm 和 /sso-callback 无需登录即可访问', async () => {
    auth.isLoggedIn = false
    await router.push('/qr-confirm')
    expect(router.currentRoute.value.path).toBe('/qr-confirm')
    await router.push('/sso-callback')
    expect(router.currentRoute.value.path).toBe('/sso-callback')
  })

  it('已登录但未取用户信息时，先调 fetchUserInfo 再放行', async () => {
    auth.isLoggedIn = true
    auth.loaded = false
    await router.push('/home')
    expect(auth.fetchUserInfo).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/home')
  })

  it('fetchUserInfo 失败时登出并跳回 /login', async () => {
    auth.isLoggedIn = true
    auth.loaded = false
    auth.fetchUserInfo.mockRejectedValueOnce(new Error('token 失效'))
    // 用上一个测试不同的路由，避免 vue-router 判定为重复导航而跳过守卫
    await router.push('/card')
    expect(auth.logout).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/login')
  })

  it('目标页面需要权限但用户没有时，跳转 /403', async () => {
    auth.isLoggedIn = true
    auth.loaded = true
    auth.hasPermission.mockReturnValue(false)
    await router.push('/chat') // /chat 菜单要求 qa:chat:list
    expect(router.currentRoute.value.path).toBe('/403')
  })

  it('目标页面需要权限且用户具备时，正常进入', async () => {
    auth.isLoggedIn = true
    auth.loaded = true
    auth.hasPermission.mockReturnValue(true)
    await router.push('/chat')
    expect(router.currentRoute.value.path).toBe('/chat')
  })
})

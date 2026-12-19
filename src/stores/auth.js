import { defineStore } from 'pinia'
import { loginApi, getUserInfoApi } from '../api/auth'

const SAVED_ACCOUNTS_KEY = 'studypal_saved_accounts'
const MAX_SAVED_ACCOUNTS = 3

function readSavedAccounts() {
  try {
    const value = JSON.parse(localStorage.getItem(SAVED_ACCOUNTS_KEY) || '[]')
    return Array.isArray(value)
      ? value.filter((account) => account?.id && account?.token)
      : []
  } catch {
    return []
  }
}

function writeSavedAccounts(accounts) {
  localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(accounts))
}

function tokenIsUsable(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    return !payload.exp || payload.exp * 1000 > Date.now()
  } catch {
    return false
  }
}

export const useAuthStore = defineStore('rbac-auth', {
  state: () => ({
    token: localStorage.getItem('rbac_token') || '',
    id: '',
    username: '',
    name: '',
    no: '',
    dept: '',
    roles: [],
    permissions: [],
    // 标记用户信息是否已经从后端取过，避免每次跳转都请求一次
    accounts: readSavedAccounts(),
    loaded: false
  }),

  getters: {
    isLoggedIn: (state) => !!state.token,

    // 核心方法：判断当前用户有没有某个权限码
    hasPermission: (state) => (code) => {
      if (!code) return true // 没标权限的菜单/按钮，视为公开
      return state.permissions.includes(code)
    }
  },

  actions: {
    async login(form) {
      const data = await loginApi(form)
      this.token = data.token
      localStorage.setItem('rbac_token', data.token)
      await this.fetchUserInfo()
    },

    // 扫码登录 / SSO 登录：拿到令牌后直接建立会话
    async loginWithToken(token) {
      this.token = token
      localStorage.setItem('rbac_token', token)
      await this.fetchUserInfo()
    },

    async ssoLogin({ token }) {
      return this.loginWithToken(token)
    },

    async fetchUserInfo() {
      const data = await getUserInfoApi()
      this.id = data.id
      this.username = data.username
      this.name = data.name
      this.no = data.no || ''
      this.dept = data.dept || ''
      this.roles = data.roles || []
      this.permissions = data.permissions || []
      this.loaded = true
      this.rememberCurrentAccount()
    },

    rememberCurrentAccount() {
      if (!this.token || !this.id || !tokenIsUsable(this.token)) return
      const account = {
        id: String(this.id),
        token: this.token,
        username: this.username,
        name: this.name,
        no: this.no,
        dept: this.dept,
        roles: [...this.roles],
        lastUsedAt: Date.now()
      }
      this.accounts = [
        account,
        ...this.accounts.filter((item) => item.id !== account.id)
      ].slice(0, MAX_SAVED_ACCOUNTS)
      writeSavedAccounts(this.accounts)
    },

    async switchAccount(accountId) {
      const target = this.accounts.find((item) => item.id === String(accountId))
      if (!target) {
        throw new Error('账号信息不存在，请重新登录')
      }
      if (target.id === String(this.id)) {
        return target
      }
      if (!tokenIsUsable(target.token)) {
        this.accounts = this.accounts.filter((item) => item.id !== target.id)
        writeSavedAccounts(this.accounts)
        throw new Error('该账号登录已过期，请重新输入密码')
      }

      const previous = {
        token: this.token,
        id: this.id,
        username: this.username,
        name: this.name,
        no: this.no,
        dept: this.dept,
        roles: [...this.roles],
        permissions: [...this.permissions],
        loaded: this.loaded
      }

      this.token = target.token
      this.id = ''
      this.username = ''
      this.name = ''
      this.no = ''
      this.dept = ''
      this.roles = []
      this.permissions = []
      this.loaded = false
      localStorage.setItem('rbac_token', target.token)

      try {
        await this.fetchUserInfo()
        return target
      } catch (error) {
        Object.assign(this, previous)
        localStorage.setItem('rbac_token', previous.token)
        throw error
      }
    },

    logout() {
      this.token = ''
      this.id = ''
      this.username = ''
      this.name = ''
      this.no = ''
      this.dept = ''
      this.roles = []
      this.permissions = []
      this.loaded = false
      localStorage.removeItem('rbac_token')
      localStorage.removeItem('rbac_mock_user')
      // 断开并清空上一个账号的聊天连接与消息（动态引入避免循环依赖）
      import('./lostChat')
        .then(({ useLostChatStore }) => useLostChatStore().reset())
        .catch(() => {})
    }
  }
})

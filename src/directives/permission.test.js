import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { permission } from './permission'
import { useAuthStore } from '../stores/auth'

vi.mock('../api/auth', () => ({ loginApi: vi.fn(), getUserInfoApi: vi.fn() }))

let wrappers = []
function mountBtn(code, permissions) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useAuthStore()
  store.permissions = permissions
  const wrapper = mount(
    { template: `<button v-permission="code" data-test="btn">操作</button>`, data: () => ({ code }) },
    // 挂到 body 上，元素才有 parentNode，指令里的 removeChild 才能生效
    { attachTo: document.body, global: { plugins: [pinia], directives: { permission } } }
  )
  wrappers.push(wrapper)
}

describe('v-permission 按钮级权限指令', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    wrappers.forEach((w) => w.unmount())
    wrappers = []
  })

  it('拥有权限码时按钮保留在 DOM 中', () => {
    mountBtn('service:repair:approve', ['service:repair:approve'])
    expect(document.querySelector('[data-test="btn"]')).not.toBeNull()
  })

  it('没有权限码时按钮从 DOM 移除', () => {
    mountBtn('service:repair:approve', ['other:perm'])
    expect(document.querySelector('[data-test="btn"]')).toBeNull()
  })

  it('未传权限码时按钮保留（视为公开）', () => {
    mountBtn('', [])
    expect(document.querySelector('[data-test="btn"]')).not.toBeNull()
  })
})

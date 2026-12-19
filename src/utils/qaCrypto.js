import request from '../api/request'

/**
 * 智能问答参数加密工具。
 *
 * 协议：前端生成临时 AES-GCM 256 密钥加密问题，再用后端 RSA-OAEP 公钥
 * 加密临时 AES 密钥。最终提交的 query 格式为：
 *
 * ENC:v1:<base64(iv)>.<base64(ciphertext)>.<base64(encryptedAesKey)>
 *
 * 公钥只用于加密，私钥始终保存在后端配置中。
 */

let publicKeyPromise = null

function bytesToBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

function base64ToBytes(value) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

async function getPublicKey() {
  if (publicKeyPromise) return publicKeyPromise
  publicKeyPromise = (async () => {
    const response = await request.get('/v1/security/public-key')
    if (!response || response.code !== 1 || !response.data?.publicKey) {
      throw new Error('获取安全公钥失败')
    }
    const bytes = base64ToBytes(response.data.publicKey)
    return crypto.subtle.importKey(
      'spki',
      bytes,
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['encrypt']
    )
  })().catch((error) => {
    publicKeyPromise = null
    throw error
  })
  return publicKeyPromise
}

/**
 * 加密智能问答问题。
 *
 * 如果浏览器不支持 Web Crypto 或公钥接口暂时不可用，保留明文提交兼容性；
 * 后端仍会执行参数长度和 XSS 校验，不会因为前端异常跳过服务端检查。
 */
export async function encryptQaQuery(query) {
  if (!query) return query
  if (typeof crypto === 'undefined' || !crypto.subtle) return query
  try {
    const publicKey = await getPublicKey()
    const aesKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt']
    )
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      new TextEncoder().encode(query)
    ))
    const rawAesKey = new Uint8Array(await crypto.subtle.exportKey('raw', aesKey))
    const encryptedKey = new Uint8Array(await crypto.subtle.encrypt(
      { name: 'RSA-OAEP' },
      publicKey,
      rawAesKey
    ))
    return [
      'ENC:v1:',
      bytesToBase64(iv),
      '.',
      bytesToBase64(ciphertext),
      '.',
      bytesToBase64(encryptedKey)
    ].join('')
  } catch (error) {
    console.warn('智能问答请求加密失败，使用明文兼容模式', error)
    return query
  }
}

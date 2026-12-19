import SparkMD5 from 'spark-md5'
import { createSHA256 } from 'hash-wasm'

/**
 * 文件完整性摘要工具。
 *
 * 上传和下载都要校验“浏览器拿到的字节”和“服务端确认的字节”完全一致：
 * - MD5 继续使用已有的 spark-md5，用于兼容旧接口和坏片定位；
 * - SHA-256 使用 hash-wasm 的增量接口，每次只读取 2MB，避免大文件一次性占用内存；
 * - 同一个文件只读取一轮，同时更新两个摘要，减少浏览器 IO 次数。
 */

const READ_SIZE = 2 * 1024 * 1024

async function readSlice(blob, start, end) {
  // Blob.arrayBuffer() 不会把整个大文件读入内存，每次只读取一个切片。
  return blob.slice(start, end).arrayBuffer()
}

/**
 * 同时计算 Blob/File 的 MD5 和 SHA-256。
 *
 * @param {Blob} blob 需要计算摘要的文件或分片
 * @param {(percent:number)=>void} onProgress 读取进度回调，范围 0~1
 * @returns {Promise<{md5:string, sha256:string}>} 小写十六进制摘要
 */
export async function calcBlobDigests(blob, onProgress) {
  if (!blob) throw new Error('文件内容为空，无法计算摘要')

  const md5 = new SparkMD5.ArrayBuffer()
  const sha256 = await createSHA256()
  sha256.init()

  const total = Math.max(blob.size, 1)
  if (blob.size === 0) {
    // 空文件也需要得到标准摘要，仍执行一次空输入收尾。
    md5.append(new ArrayBuffer(0))
    sha256.update(new Uint8Array(0))
  } else {
    for (let offset = 0; offset < blob.size; offset += READ_SIZE) {
      const end = Math.min(offset + READ_SIZE, blob.size)
      const buffer = await readSlice(blob, offset, end)
      md5.append(buffer)
      sha256.update(new Uint8Array(buffer))
      if (onProgress) onProgress(Math.min(1, end / total))
    }
  }

  return {
    md5: md5.end(),
    sha256: sha256.digest('hex')
  }
}

/**
 * 只计算 SHA-256，供下载完成后的整文件校验使用。
 * 采用增量更新方式，下载一个几百 MB 的文件也不会额外创建同等大小的 ArrayBuffer。
 */
export async function calcBlobSha256(blob, onProgress) {
  if (!blob) throw new Error('文件内容为空，无法计算 SHA-256')

  const sha256 = await createSHA256()
  sha256.init()
  const total = Math.max(blob.size, 1)

  if (blob.size === 0) {
    sha256.update(new Uint8Array(0))
  } else {
    for (let offset = 0; offset < blob.size; offset += READ_SIZE) {
      const end = Math.min(offset + READ_SIZE, blob.size)
      const buffer = await readSlice(blob, offset, end)
      sha256.update(new Uint8Array(buffer))
      if (onProgress) onProgress(Math.min(1, end / total))
    }
  }
  return sha256.digest('hex')
}

/** 统一转成小写，方便忽略服务端或浏览器返回的大小写差异。 */
export function normalizeDigest(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

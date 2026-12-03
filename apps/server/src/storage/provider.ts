import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import sharp from 'sharp'
import { CONFIG } from '../config.js'

export interface StorageProvider {
  putObject(input: {
    key: string
    body: Buffer
    contentType: string
  }): Promise<{ key: string; url: string }>
  deleteObject(key: string): Promise<void>
  getPublicUrl(key: string): string
}

class LocalStorageProvider implements StorageProvider {
  async putObject(input: {
    key: string
    body: Buffer
    contentType: string
  }): Promise<{ key: string; url: string }> {
    const cleanKey = input.key.replace(/^\/+/, '').replace(/\.\./g, '')
    const fullPath = path.join(CONFIG.storageLocalDir, cleanKey)
    await fs.mkdir(path.dirname(fullPath), { recursive: true })
    await fs.writeFile(fullPath, input.body)
    return { key: cleanKey, url: this.getPublicUrl(cleanKey) }
  }

  async deleteObject(key: string): Promise<void> {
    const cleanKey = key.replace(/^\/+/, '').replace(/\.\./g, '')
    const fullPath = path.join(CONFIG.storageLocalDir, cleanKey)
    await fs.unlink(fullPath).catch(() => {})
  }

  getPublicUrl(key: string): string {
    const cleanKey = key.replace(/^\/+/, '')
    return `${CONFIG.storagePublicPrefix}/${cleanKey}`
  }
}

class S3StorageProvider implements StorageProvider {
  private client: S3Client

  constructor() {
    this.client = new S3Client({
      region: CONFIG.s3Region || 'us-east-1',
      endpoint: CONFIG.s3Endpoint || undefined,
      forcePathStyle: Boolean(CONFIG.s3Endpoint),
      credentials: {
        accessKeyId: CONFIG.s3AccessKey,
        secretAccessKey: CONFIG.s3SecretKey,
      },
    })
  }

  async putObject(input: {
    key: string
    body: Buffer
    contentType: string
  }): Promise<{ key: string; url: string }> {
    const cleanKey = input.key.replace(/^\/+/, '')
    await this.client.send(
      new PutObjectCommand({
        Bucket: CONFIG.s3Bucket,
        Key: cleanKey,
        Body: input.body,
        ContentType: input.contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    )
    return { key: cleanKey, url: this.getPublicUrl(cleanKey) }
  }

  async deleteObject(key: string): Promise<void> {
    const cleanKey = key.replace(/^\/+/, '')
    await this.client
      .send(
        new DeleteObjectCommand({
          Bucket: CONFIG.s3Bucket,
          Key: cleanKey,
        }),
      )
      .catch(() => {})
  }

  getPublicUrl(key: string): string {
    const cleanKey = key.replace(/^\/+/, '')
    if (CONFIG.s3PublicUrl) {
      return `${CONFIG.s3PublicUrl}/${cleanKey}`
    }
    return `${CONFIG.s3Endpoint.replace(/\/+$/, '')}/${CONFIG.s3Bucket}/${cleanKey}`
  }
}

let providerInstance: StorageProvider | null = null

export function getStorage(): StorageProvider {
  if (providerInstance) return providerInstance
  if (
    CONFIG.storageDriver === 's3' &&
    CONFIG.s3Bucket &&
    CONFIG.s3AccessKey &&
    CONFIG.s3SecretKey
  ) {
    providerInstance = new S3StorageProvider()
  } else {
    providerInstance = new LocalStorageProvider()
  }
  return providerInstance
}

export interface PersistedImageAsset {
  url: string
  thumbUrl: string
  aspectRatio: number
  width: number
  height: number
  mimeType: string
  buffer: Buffer
}

/**
 * Normalizes an uploaded or generated image buffer, stores both full-resolution
 * asset and a fast 640px WebP thumbnail, and computes aspectRatio (width / height
 * matching templates_all.json or height/width? Wait: let's check aspect_ratio convention!).
 */
/**
 * Preserves the exact original image bytes returned by upstream (e.g. lossless PNG)
 * without resizing or lossy WebP re-encoding, while extracting dimensions for aspect ratio.
 */
export async function encodeBufferToInMemoryWebpDataUrl(
  rawBuffer: Buffer,
  hintMimeType?: string,
): Promise<{ dataUrl: string; aspectRatio: number; mimeType: string }> {
  const meta = await sharp(rawBuffer).metadata().catch(() => null)
  const swapped = Boolean(meta?.orientation && meta.orientation >= 5)
  const rawW = meta?.width || 1024
  const rawH = meta?.height || 1280
  const w = swapped ? rawH : rawW
  const h = swapped ? rawW : rawH
  const aspectRatio = Math.round((w / Math.max(1, h)) * 1000) / 1000

  const fmt = meta?.format?.toLowerCase()
  const mimeType =
    fmt === 'png'
      ? 'image/png'
      : fmt === 'webp'
        ? 'image/webp'
        : fmt === 'gif'
          ? 'image/gif'
          : fmt === 'avif'
            ? 'image/avif'
            : fmt === 'jpeg' || fmt === 'jpg'
              ? 'image/jpeg'
              : hintMimeType || 'image/png'

  return {
    dataUrl: `data:${mimeType};base64,${rawBuffer.toString('base64')}`,
    aspectRatio,
    mimeType,
  }
}

export async function persistImageAsset(
  rawBuffer: Buffer,
  folder: 'refs' | 'works' | 'avatars' | 'community',
): Promise<PersistedImageAsset> {
  const storage = getStorage()
  const id = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`
  const dateFolder = new Date().toISOString().slice(0, 10)

  if (folder === 'avatars') {
    const avatarBuf = await sharp(rawBuffer)
      .rotate()
      .resize(256, 256, { fit: 'cover' })
      .webp({ quality: 86 })
      .toBuffer()
    const saved = await storage.putObject({
      key: `avatars/${dateFolder}/${id}.webp`,
      body: avatarBuf,
      contentType: 'image/webp',
    })
    return {
      url: saved.url,
      thumbUrl: saved.url,
      aspectRatio: 1,
      width: 256,
      height: 256,
      mimeType: 'image/webp',
      buffer: avatarBuf,
    }
  }

  const meta = await sharp(rawBuffer).metadata()
  const rawFmt = String(meta.format || '').toLowerCase()
  const fmt =
    rawFmt === 'png'
      ? 'png'
      : rawFmt === 'webp'
        ? 'webp'
        : rawFmt === 'gif'
          ? 'gif'
          : rawFmt === 'avif'
            ? 'avif'
            : 'jpeg'
  const ext = fmt === 'jpeg' ? 'jpg' : fmt
  const contentType = `image/${fmt}`

  const fullBuf = rawBuffer
  const swapped = Boolean(meta.orientation && meta.orientation >= 5)
  const width = (swapped ? meta.height : meta.width) || 1024
  const height = (swapped ? meta.width : meta.height) || 1280
  const rawRatio = width / Math.max(1, height)
  const aspectRatio = Math.round(Math.min(1.8, Math.max(0.55, rawRatio)) * 100) / 100

  const thumbBuf = await sharp(rawBuffer)
    .rotate()
    .resize(640, 960, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer()

  const finalExt = ext
  const finalType = contentType

  const [fullSaved, thumbSaved] = await Promise.all([
    storage.putObject({
      key: `${folder}/${dateFolder}/${id}.${finalExt}`,
      body: fullBuf,
      contentType: finalType,
    }),
    storage.putObject({
      key: `${folder}/${dateFolder}/${id}_thumb.webp`,
      body: thumbBuf,
      contentType: 'image/webp',
    }),
  ])

  return {
    url: fullSaved.url,
    thumbUrl: thumbSaved.url,
    aspectRatio,
    width,
    height,
    mimeType: finalType,
    buffer: fullBuf,
  }
}

export function decodeDataUrl(dataUrl: string): { buffer: Buffer; mimeType: string } {
  const match = /^data:([^;,]+)?(?:;base64)?,([\s\S]+)$/i.exec(dataUrl.trim())
  if (!match) {
    return {
      buffer: Buffer.from(dataUrl.replace(/\s/g, ''), 'base64'),
      mimeType: 'image/png',
    }
  }
  const mimeType = match[1] || 'image/png'
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64')
  return { buffer, mimeType }
}

/**
 * Resolves a local `/uploads/...` URL, `data:...` URL, or remote `https://...` URL
 * into raw bytes + MIME type so `/v1/images/edits` can upload it as multipart FormData.
 */
export async function resolveImageSourceToBuffer(
  src: string,
): Promise<{ buffer: Buffer; mimeType: string }> {
  const trimmed = src.trim()
  if (trimmed.startsWith('data:')) {
    return decodeDataUrl(trimmed)
  }

  if (trimmed.startsWith(`${CONFIG.storagePublicPrefix}/`)) {
    const rel = trimmed
      .slice(CONFIG.storagePublicPrefix.length)
      .replace(/^\/+/, '')
      .replace(/\.\./g, '')
    const fullPath = path.join(CONFIG.storageLocalDir, rel)
    const buffer = await fs.readFile(fullPath)
    const ext = path.extname(rel).toLowerCase()
    const mimeType =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/jpeg'
    return { buffer, mimeType }
  }

  if (/^https?:\/\//i.test(trimmed)) {
    const res = await fetch(trimmed, {
      signal: AbortSignal.timeout(30_000),
    })
    if (!res.ok) {
      throw new Error(`下载参考图失败 (HTTP ${res.status})`)
    }
    const arrayBuf = await res.arrayBuffer()
    const contentType = res.headers.get('content-type') || 'image/jpeg'
    return {
      buffer: Buffer.from(arrayBuf),
      mimeType: contentType.split(';')[0].trim() || 'image/jpeg',
    }
  }

  throw new Error('不支持的图片地址格式')
}

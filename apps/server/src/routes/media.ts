import fs from 'node:fs/promises'
import path from 'node:path'
import { Hono } from 'hono'
import { CONFIG } from '../config.js'
import { optionalAuth, requireAuth, type AppVariables } from '../middleware/auth.js'
import {
  decodeDataUrl,
  persistImageAsset,
} from '../storage/provider.js'

export const mediaRoutes = new Hono<{ Variables: AppVariables }>()

mediaRoutes.post('/uploads/reference', requireAuth, async (c) => {
  const contentType = c.req.header('content-type') || ''
  let buffer: Buffer

  if (contentType.includes('multipart/form-data')) {
    const form = await c.req.formData()
    const file = form.get('file')
    if (!(file instanceof File)) {
      return c.json({ error: '请选择要上传的图片' }, 400)
    }
    if (file.size > 20 * 1024 * 1024) {
      return c.json({ error: '单张图片大小请控制在 20MB 以内' }, 400)
    }
    buffer = Buffer.from(await file.arrayBuffer())
  } else {
    const body = await c.req
      .json<{ dataUrl?: string }>()
      .catch(() => ({} as { dataUrl?: string }))
    if (!body.dataUrl) {
      return c.json({ error: '缺少图片数据' }, 400)
    }
    buffer = decodeDataUrl(body.dataUrl).buffer
  }

  const saved = await persistImageAsset(buffer, 'refs')
  return c.json({
    url: saved.url,
    thumbUrl: saved.thumbUrl,
    aspectRatio: saved.aspectRatio,
    width: saved.width,
    height: saved.height,
  })
})

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'inner-oss-wlcb.bellecdn.cn',
  'chatgpt2api.264341.xyz',
  'chatgpt2api.343426.xyz',
  new URL(CONFIG.sub2apiBaseUrl).hostname,
  ...(CONFIG.s3PublicUrl ? [new URL(CONFIG.s3PublicUrl).hostname] : []),
])

function alignFilenameWithMime(rawName: string, mime: string): string {
  const cleanMime = mime.split(';')[0].trim().toLowerCase()
  const ext =
    cleanMime === 'image/png'
      ? '.png'
      : cleanMime === 'image/webp'
        ? '.webp'
        : cleanMime === 'image/gif'
          ? '.gif'
          : cleanMime === 'image/avif'
            ? '.avif'
            : '.jpg'
  return rawName.replace(/\.[a-z0-9]+$/i, '') + ext
}

mediaRoutes.get('/files/download', optionalAuth, async (c) => {
  const targetUrl = (c.req.query('url') || '').trim()
  const rawName = (c.req.query('filename') || `guangxia-${Date.now()}.png`)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80)

  if (!targetUrl) {
    return c.json({ error: '缺少下载地址' }, 400)
  }

  // Local `/uploads/...` file
  if (targetUrl.startsWith(`${CONFIG.storagePublicPrefix}/`)) {
    const rel = targetUrl
      .slice(CONFIG.storagePublicPrefix.length)
      .replace(/^\/+/, '')
      .replace(/\.\./g, '')
    const fullPath = path.join(CONFIG.storageLocalDir, rel)
    try {
      const buf = await fs.readFile(fullPath)
      const ext = path.extname(rel).toLowerCase()
      const mime =
        ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : ext === '.gif'
              ? 'image/gif'
              : ext === '.avif'
                ? 'image/avif'
                : 'image/jpeg'
      const downloadName = alignFilenameWithMime(rawName, mime)
      return new Response(new Uint8Array(buf), {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Disposition': `attachment; filename="${downloadName}"`,
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      })
    } catch {
      return c.json({ error: '文件不存在' }, 404)
    }
  }

  // Remote whitelisted CDN URL (prevents SSRF)
  let parsedUrl: URL
  try {
    parsedUrl = new URL(targetUrl)
  } catch {
    return c.json({ error: '非法的文件地址' }, 400)
  }

  if (
    (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') ||
    !ALLOWED_DOWNLOAD_HOSTS.has(parsedUrl.hostname)
  ) {
    return c.json({ error: '不允许代理下载该域名资源' }, 403)
  }

  const upstream = await fetch(parsedUrl.toString(), {
    signal: AbortSignal.timeout(30_000),
  })
  if (!upstream.ok || !upstream.body) {
    return c.json({ error: '远程图片拉取失败' }, 502)
  }

  const contentType = upstream.headers.get('content-type') || 'image/jpeg'
  const downloadName = alignFilenameWithMime(rawName, contentType)
  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${downloadName}"`,
      'Cache-Control': 'public, max-age=86400',
    },
  })
})

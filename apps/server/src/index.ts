import tls from 'node:tls'
import fs from 'node:fs/promises'
import path from 'node:path'

// Avoid OpenSSL 3.5 post-quantum multi-packet ClientHello ECONNRESET on Cloudflare edges
tls.DEFAULT_ECDH_CURVE = 'X25519:P-256:P-384'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { CONFIG } from './config.js'
import { bootstrapDatabase } from './db/bootstrap.js'
import { getDb } from './db/client.js'
import type { AppVariables } from './middleware/auth.js'
import { accountRoutes } from './routes/account.js'
import { authRoutes } from './routes/auth.js'
import { chatRoutes } from './routes/chat.js'
import { imageRoutes } from './routes/images.js'
import { inspirationRoutes } from './routes/inspiration.js'
import { mediaRoutes } from './routes/media.js'
import { sessionRoutes } from './routes/sessions.js'

const app = new Hono<{ Variables: AppVariables }>()

app.use(
  '/api/*',
  cors({
    origin: (origin) => origin || '*',
    credentials: true,
  }),
)

app.onError((err, c) => {
  console.error('[server error]', err)
  return c.json(
    {
      error: err.message || '服务器处理请求时发生异常',
    },
    500,
  )
})

app.get('/api/health', async (c) => {
  const db = await getDb()
  const tplRes = await db.query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM templates WHERE is_deleted = FALSE`,
  )
  return c.json({
    ok: true,
    service: 'guangxia-server',
    dbDriver: db.driver,
    templatesCount: tplRes.rows[0]?.cnt ?? 0,
    sub2apiBaseUrl: CONFIG.sub2apiBaseUrl,
    time: new Date().toISOString(),
  })
})

// Serve local uploaded assets (`/uploads/*`)
app.get(`${CONFIG.storagePublicPrefix}/*`, async (c) => {
  const reqPath = c.req.path
  const rel = reqPath
    .slice(CONFIG.storagePublicPrefix.length)
    .replace(/^\/+/, '')
    .replace(/\.\./g, '')
  const fullPath = path.join(CONFIG.storageLocalDir, rel)

  try {
    const buf = await fs.readFile(fullPath)
    const ext = path.extname(rel).toLowerCase()
    const contentType =
      ext === '.webp'
        ? 'image/webp'
        : ext === '.png'
          ? 'image/png'
          : 'image/jpeg'
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  } catch {
    return c.notFound()
  }
})

// Mount business API routers
app.route('/api/auth', authRoutes)
app.route('/api', accountRoutes)
app.route('/api', mediaRoutes)
app.route('/api', sessionRoutes)
app.route('/api', imageRoutes)
app.route('/api', chatRoutes)
app.route('/api', inspirationRoutes)

async function main() {
  await fs.mkdir(CONFIG.storageLocalDir, { recursive: true })
  await bootstrapDatabase()

  serve({ fetch: app.fetch, port: CONFIG.port }, (info) => {
    console.log(
      `[server] GuangXia API listening on http://localhost:${info.port}`,
    )
  })
}

main().catch((err) => {
  console.error('[server] Fatal startup error:', err)
  process.exit(1)
})

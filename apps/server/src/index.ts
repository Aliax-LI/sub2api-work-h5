import { serve } from '@hono/node-server'
import { Hono } from 'hono'

const app = new Hono()

app.get('/api/health', (c) => {
  return c.json({ ok: true, service: 'guangxia-server', time: new Date().toISOString() })
})

const port = Number(process.env.PORT || 3100)
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`GuangXia server listening on http://localhost:${info.port}`)
})

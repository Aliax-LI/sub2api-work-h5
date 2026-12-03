import { Hono } from 'hono'
import type {
  ChatMessageItem,
  ChatSessionItem,
  GeneratedOutput,
  PromptRecipe,
  SessionKind,
} from '@guangxia/shared'
import { getDb } from '../db/client.js'
import { requireAuth, type AppVariables } from '../middleware/auth.js'

export const sessionRoutes = new Hono<{ Variables: AppVariables }>()

sessionRoutes.use('/sessions*', requireAuth)

export function formatShortTime(input: string | Date): string {
  const d = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(d.getTime())) return '刚刚'
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000)
  if (diffSec < 60) return '刚刚'
  const now = new Date()
  const hm = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return `今天 ${hm}`
  }
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
}

export interface DbSessionRow {
  id: string
  user_id: string
  kind: SessionKind
  title: string
  cover_url: string
  message_count: number
  created_at: string | Date
  updated_at: string | Date
}

export interface DbMessageRow {
  id: string
  session_id: string
  role: 'user' | 'assistant'
  text: string
  ref_images_json: string[]
  outputs_json: GeneratedOutput[]
  prompt_recipes_json: PromptRecipe[]
  task_id: string | null
  cost_credits: string | number
  created_at: string | Date
}

export function serializeMessageRow(
  m: DbMessageRow,
  publishedByWorkId?: Map<string, string>,
): ChatMessageItem {
  const outputs = Array.isArray(m.outputs_json)
    ? m.outputs_json.map((o) => ({
        ...o,
        publishedPostId:
          o.workId && publishedByWorkId?.has(o.workId)
            ? publishedByWorkId.get(o.workId)!
            : (o.publishedPostId ?? null),
      }))
    : undefined

  return {
    id: m.id,
    role: m.role,
    text: m.text || '',
    refImages:
      Array.isArray(m.ref_images_json) && m.ref_images_json.length > 0
        ? m.ref_images_json
        : undefined,
    outputs: outputs && outputs.length > 0 ? outputs : undefined,
    recipes:
      Array.isArray(m.prompt_recipes_json) && m.prompt_recipes_json.length > 0
        ? m.prompt_recipes_json
        : undefined,
    costCredits: Number(m.cost_credits) || undefined,
    createdAt: formatShortTime(m.created_at),
  }
}

sessionRoutes.get('/sessions', async (c) => {
  const userRow = c.get('userRow')!
  const db = await getDb()

  const sessRes = await db.query<DbSessionRow>(
    `SELECT * FROM chat_sessions
     WHERE user_id = $1 AND is_deleted = FALSE
     ORDER BY updated_at DESC
     LIMIT 50`,
    [userRow.id],
  )

  if (sessRes.rows.length === 0) {
    return c.json({ sessions: [] as ChatSessionItem[] })
  }

  const sessIds = sessRes.rows.map((s) => s.id)
  const [msgRes, pubRes] = await Promise.all([
    db.query<DbMessageRow>(
      `SELECT * FROM chat_messages
       WHERE session_id = ANY($1::uuid[]) AND is_deleted = FALSE
       ORDER BY created_at ASC`,
      [sessIds],
    ),
    db.query<{ work_id: string; id: string }>(
      `SELECT work_id, id FROM community_posts
       WHERE user_id = $1 AND is_deleted = FALSE`,
      [userRow.id],
    ),
  ])

  const publishedByWorkId = new Map<string, string>()
  for (const p of pubRes.rows) {
    publishedByWorkId.set(p.work_id, p.id)
  }

  const msgsBySession = new Map<string, ChatMessageItem[]>()
  for (const m of msgRes.rows) {
    const list = msgsBySession.get(m.session_id) || []
    list.push(serializeMessageRow(m, publishedByWorkId))
    msgsBySession.set(m.session_id, list)
  }

  const sessions: ChatSessionItem[] = sessRes.rows.map((s) => {
    const messages = msgsBySession.get(s.id) || []
    return {
      id: s.id,
      kind: s.kind,
      title: s.title,
      coverUrl: s.cover_url || undefined,
      messageCount: messages.length,
      updatedAt: formatShortTime(s.updated_at),
      messages,
    }
  })

  return c.json({ sessions })
})

sessionRoutes.post('/sessions', async (c) => {
  const userRow = c.get('userRow')!
  const db = await getDb()
  const body = await c.req
    .json<{ kind?: SessionKind; title?: string }>()
    .catch(() => ({} as { kind?: SessionKind; title?: string }))

  const kind: SessionKind = body.kind === 'assistant' ? 'assistant' : 'image'
  const title =
    body.title?.trim().slice(0, 120) || (kind === 'assistant' ? '新助手' : '新创作')

  const ins = await db.query<DbSessionRow>(
    `INSERT INTO chat_sessions (user_id, kind, title)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [userRow.id, kind, title],
  )
  const s = ins.rows[0]

  return c.json(
    {
      session: {
        id: s.id,
        kind: s.kind,
        title: s.title,
        coverUrl: s.cover_url || undefined,
        messageCount: 0,
        updatedAt: '刚刚',
        messages: [],
      } satisfies ChatSessionItem,
    },
    201,
  )
})

sessionRoutes.delete('/sessions/:id', async (c) => {
  const userRow = c.get('userRow')!
  const sessionId = c.req.param('id')
  const db = await getDb()

  const upd = await db.query(
    `UPDATE chat_sessions
     SET is_deleted = TRUE, deleted_at = NOW()
     WHERE id = $1 AND user_id = $2 AND is_deleted = FALSE`,
    [sessionId, userRow.id],
  )
  if (upd.rowCount > 0) {
    await db.query(
      `UPDATE chat_messages
       SET is_deleted = TRUE, deleted_at = NOW()
       WHERE session_id = $1 AND is_deleted = FALSE`,
      [sessionId],
    )
  }
  return c.json({ ok: true })
})

sessionRoutes.post('/sessions/:id/restore', async (c) => {
  const userRow = c.get('userRow')!
  const sessionId = c.req.param('id')
  const db = await getDb()

  await db.query(
    `UPDATE chat_sessions
     SET is_deleted = FALSE, deleted_at = NULL
     WHERE id = $1 AND user_id = $2`,
    [sessionId, userRow.id],
  )
  await db.query(
    `UPDATE chat_messages
     SET is_deleted = FALSE, deleted_at = NULL
     WHERE session_id = $1`,
    [sessionId],
  )
  return c.json({ ok: true })
})

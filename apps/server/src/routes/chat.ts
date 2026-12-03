import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { CONFIG } from '../config.js'
import { getDb } from '../db/client.js'
import { requireAuth, type AppVariables } from '../middleware/auth.js'
import { withSub2AccessToken } from '../services/authSession.js'
import {
  ensureDedicatedApiKey,
  humanizeGatewayError,
  streamSub2AssistantChat,
} from '../services/sub2api.js'
import {
  decodeDataUrl,
  persistImageAsset,
  resolveImageSourceToBuffer,
} from '../storage/provider.js'
import {
  serializeMessageRow,
  type DbMessageRow,
  type DbSessionRow,
} from './sessions.js'

export const chatRoutes = new Hono<{ Variables: AppVariables }>()

chatRoutes.use('/chat/*', requireAuth)

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

async function toUpstreamVisionUrl(src: string): Promise<string> {
  if (/^https?:\/\//i.test(src) && !/localhost|127\.0\.0\.1/.test(src)) {
    return src
  }
  if (src.startsWith('data:image/')) {
    return src
  }
  const { buffer, mimeType } = await resolveImageSourceToBuffer(src)
  return `data:${mimeType};base64,${buffer.toString('base64')}`
}

chatRoutes.post('/chat/stream', async (c) => {
  const userRow = c.get('userRow')!
  const authSession = c.get('authSession')!
  const db = await getDb()

  const body = await c.req.json<{
    sessionId?: string
    text?: string
    refImages?: string[]
  }>()

  const rawText = (body.text || '').trim()
  const rawRefs = Array.isArray(body.refImages) ? body.refImages.slice(0, 4) : []

  if (!rawText && rawRefs.length === 0) {
    return c.json({ error: '请输入画面想法或上传参考图' }, 400)
  }

  let apiKey = userRow.bound_api_key
  if (!apiKey || apiKey.length < 20) {
    const ensured = await withSub2AccessToken(authSession, (tk) =>
      ensureDedicatedApiKey(
        tk,
        userRow.bound_group_id ? Number(userRow.bound_group_id) : undefined,
      ),
    )
    apiKey = ensured.apiKey
    await db.query(
      `UPDATE users
       SET bound_key_id = $2, bound_api_key = $3, bound_group_id = $4, bound_group_name = $5, bound_group_allows_image = $6
       WHERE id = $1`,
      [
        userRow.id,
        ensured.keyId,
        ensured.apiKey,
        ensured.groupId,
        ensured.groupName,
        ensured.allowsImage,
      ],
    )
  }

  // Persist any inline data URLs cleanly
  const storedRefs: string[] = []
  for (const r of rawRefs) {
    if (r.startsWith('data:image/')) {
      const { buffer } = decodeDataUrl(r)
      const saved = await persistImageAsset(buffer, 'refs')
      storedRefs.push(saved.url)
    } else if (r.trim()) {
      storedRefs.push(r.trim())
    }
  }

  const displayUserText = rawText || '请分析这张参考图的光影构图并给出同款生图方案'

  let sessionRow: DbSessionRow | undefined
  if (body.sessionId && UUID_RE.test(body.sessionId)) {
    const found = await db.query<DbSessionRow>(
      `SELECT * FROM chat_sessions WHERE id = $1 AND user_id = $2 AND is_deleted = FALSE LIMIT 1`,
      [body.sessionId, userRow.id],
    )
    sessionRow = found.rows[0]
  }
  if (!sessionRow) {
    const ins = await db.query<DbSessionRow>(
      `INSERT INTO chat_sessions (user_id, kind, title)
       VALUES ($1, 'assistant', $2)
       RETURNING *`,
      [userRow.id, displayUserText.slice(0, 22)],
    )
    sessionRow = ins.rows[0]
  } else if (sessionRow.message_count === 0) {
    const upd = await db.query<DbSessionRow>(
      `UPDATE chat_sessions SET title = $2 WHERE id = $1 RETURNING *`,
      [sessionRow.id, displayUserText.slice(0, 22)],
    )
    sessionRow = upd.rows[0]
  }

  // Load recent conversation context (last 10 messages)
  const historyRes = await db.query<DbMessageRow>(
    `SELECT * FROM chat_messages
     WHERE session_id = $1 AND is_deleted = FALSE
     ORDER BY created_at DESC
     LIMIT 10`,
    [sessionRow.id],
  )
  const priorHistory = historyRes.rows.reverse()

  const userMsgIns = await db.query<DbMessageRow>(
    `INSERT INTO chat_messages (session_id, role, text, ref_images_json)
     VALUES ($1, 'user', $2, $3::jsonb)
     RETURNING *`,
    [sessionRow.id, displayUserText, JSON.stringify(storedRefs)],
  )

  const assistantMsgIns = await db.query<DbMessageRow>(
    `INSERT INTO chat_messages (session_id, role, text)
     VALUES ($1, 'assistant', '正在构思光影与构图方案…')
     RETURNING *`,
    [sessionRow.id],
  )

  await db.query(
    `UPDATE chat_sessions SET message_count = message_count + 2 WHERE id = $1`,
    [sessionRow.id],
  )

  const upstreamVisionRefs = await Promise.all(
    storedRefs.map((u) => toUpstreamVisionUrl(u).catch(() => '')),
  ).then((arr) => arr.filter(Boolean))

  const fullHistory = [
    ...priorHistory.map((m) => ({
      role: m.role,
      text: m.text,
    })),
    {
      role: 'user' as const,
      text: displayUserText,
      refImages: upstreamVisionRefs,
    },
  ]

  return streamSSE(c, async (stream) => {
    const abortController = new AbortController()
    stream.onAbort(() => {
      abortController.abort()
    })

    await stream.writeSSE({
      event: 'meta',
      data: JSON.stringify({
        sessionId: sessionRow!.id,
        sessionTitle: sessionRow!.title,
        userMessage: serializeMessageRow(userMsgIns.rows[0]),
        assistantMessage: serializeMessageRow(assistantMsgIns.rows[0]),
      }),
    })

    try {
      const result = await streamSub2AssistantChat({
        apiKey,
        history: fullHistory,
        signal: abortController.signal,
        onProgress: ({ visibleText, recipes, generatingRecipe }) => {
          void stream.writeSSE({
            event: 'delta',
            data: JSON.stringify({
              messageId: assistantMsgIns.rows[0].id,
              text: visibleText,
              recipes,
              generatingRecipe,
            }),
          })
        },
      })

      const upd = await db.query<DbMessageRow>(
        `UPDATE chat_messages
         SET text = $2, prompt_recipes_json = $3::jsonb
         WHERE id = $1
         RETURNING *`,
        [
          assistantMsgIns.rows[0].id,
          result.visibleText,
          JSON.stringify(result.recipes),
        ],
      )

      await stream.writeSSE({
        event: 'done',
        data: JSON.stringify({
          sessionId: sessionRow!.id,
          message: serializeMessageRow(upd.rows[0]),
        }),
      })
    } catch (err) {
      const friendly = humanizeGatewayError(
        (err as Error).message || `${CONFIG.sub2apiAppKeyName} 助手暂不可用`,
      )
      await db.query(
        `UPDATE chat_messages SET text = $2 WHERE id = $1`,
        [assistantMsgIns.rows[0].id, friendly],
      )
      await stream.writeSSE({
        event: 'error',
        data: JSON.stringify({
          messageId: assistantMsgIns.rows[0].id,
          error: friendly,
        }),
      })
    }
  })
})

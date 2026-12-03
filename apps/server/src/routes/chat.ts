import crypto from 'node:crypto'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import type { ChatMessageItem } from '@guangxia/shared'
import { CONFIG } from '../config.js'
import { getDb } from '../db/client.js'
import { requireAuth, type AppVariables } from '../middleware/auth.js'
import {
  serializeUserProfile,
  withSub2AccessToken,
} from '../services/authSession.js'
import {
  ensureDedicatedApiKey,
  humanizeGatewayError,
  streamSub2AssistantChat,
} from '../services/sub2api.js'
import { resolveImageSourceToBuffer } from '../storage/provider.js'

export const chatRoutes = new Hono<{ Variables: AppVariables }>()

chatRoutes.use('/chat/*', requireAuth)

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

  const body = await c.req.json<{
    sessionId?: string
    text?: string
    refImages?: string[]
    history?: Array<{
      role: 'user' | 'assistant'
      text: string
    }>
    model?: string
  }>()

  const rawText = (body.text || '').trim()
  const rawRefs = Array.isArray(body.refImages) ? body.refImages.slice(0, 4) : []

  if (!rawText && rawRefs.length === 0) {
    return c.json({ error: '请输入画面想法或上传参考图' }, 400)
  }

  let apiKey = userRow.bound_api_key
  if (!apiKey || apiKey.length < 20) {
    const db = await getDb()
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

  const displayUserText =
    rawText || '请分析这张参考图的光影构图并给出同款生图方案'
  const sessionId = body.sessionId || `sess-${crypto.randomUUID()}`

  const priorHistory = Array.isArray(body.history)
    ? body.history
        .slice(-10)
        .map((m) => ({
          role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
          text: String(m.text || ''),
        }))
    : []

  const upstreamVisionRefs = await Promise.all(
    rawRefs.map((u) => toUpstreamVisionUrl(u).catch(() => '')),
  ).then((arr) => arr.filter(Boolean))

  const fullHistory = [
    ...priorHistory,
    {
      role: 'user' as const,
      text: displayUserText,
      refImages: upstreamVisionRefs,
    },
  ]

  const userMessage: ChatMessageItem = {
    id: crypto.randomUUID(),
    role: 'user',
    text: displayUserText,
    createdAt: '刚刚',
  }
  const assistantMessage: ChatMessageItem = {
    id: crypto.randomUUID(),
    role: 'assistant',
    text: '正在构思光影与构图方案…',
    createdAt: '刚刚',
  }

  return streamSSE(c, async (stream) => {
    const abortController = new AbortController()
    stream.onAbort(() => {
      abortController.abort()
    })

    await stream.writeSSE({
      event: 'meta',
      data: JSON.stringify({
        sessionId,
        sessionTitle: displayUserText.slice(0, 22),
        userMessage,
        assistantMessage,
      }),
    })

    try {
      const profile = serializeUserProfile(userRow)
      const chosenChatModel =
        (
          body.model ||
          profile.preferences.defaultChatModel ||
          CONFIG.sub2apiDefaultChatModel
        ).trim() || 'auto'

      const result = await streamSub2AssistantChat({
        apiKey,
        model: chosenChatModel,
        history: fullHistory,
        signal: abortController.signal,
        onProgress: ({ visibleText, recipes, generatingRecipe }) => {
          void stream.writeSSE({
            event: 'delta',
            data: JSON.stringify({
              messageId: assistantMessage.id,
              text: visibleText,
              recipes,
              generatingRecipe,
            }),
          })
        },
      })

      const finalMsg: ChatMessageItem = {
        id: assistantMessage.id,
        role: 'assistant',
        text: result.visibleText,
        recipes: result.recipes.length > 0 ? result.recipes : undefined,
        createdAt: '刚刚',
      }

      await stream.writeSSE({
        event: 'done',
        data: JSON.stringify({
          sessionId,
          message: finalMsg,
        }),
      })
    } catch (err) {
      const friendly = humanizeGatewayError(
        (err as Error).message || `${CONFIG.sub2apiAppKeyName} 助手暂不可用`,
      )
      await stream.writeSSE({
        event: 'error',
        data: JSON.stringify({
          messageId: assistantMessage.id,
          error: friendly,
        }),
      })
    }
  })
})

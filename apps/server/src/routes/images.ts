import crypto from 'node:crypto'
import { Hono } from 'hono'
import type {
  AspectRatioId,
  ChatMessageItem,
  GeneratedOutput,
  ImageQualityId,
} from '@guangxia/shared'
import { CONFIG } from '../config.js'
import { getDb } from '../db/client.js'
import { requireAuth, type AppVariables } from '../middleware/auth.js'
import {
  serializeUserProfile,
  withSub2AccessToken,
  type AuthSessionRow,
  type UserRow,
} from '../services/authSession.js'
import {
  callSub2ImageGeneration,
  ensureDedicatedApiKey,
  humanizeGatewayError,
  isGroupMismatchError,
  resilientFetch,
} from '../services/sub2api.js'
import {
  encodeBufferToInMemoryWebpDataUrl,
  resolveImageSourceToBuffer,
} from '../storage/provider.js'

export const imageRoutes = new Hono<{ Variables: AppVariables }>()

imageRoutes.use('/images/*', requireAuth)

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

interface EphemeralTaskState {
  id: string
  userId: string
  sessionId: string
  messageId: string
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled'
  progress: number
  errorMessage?: string
  outputs: GeneratedOutput[]
  controller: AbortController
  createdAt: number
}

// Ephemeral in-memory task store — generated images never touch server disk or PostgreSQL!
const ephemeralTasks = new Map<string, EphemeralTaskState>()

const TASK_TTL_MS = 10 * 60 * 1000
setInterval(() => {
  const cutoff = Date.now() - TASK_TTL_MS
  for (const [id, task] of ephemeralTasks.entries()) {
    if (task.createdAt < cutoff) {
      ephemeralTasks.delete(id)
    }
  }
}, 60_000).unref?.()

async function ensureUserApiKey(
  userRow: UserRow,
  authSession: AuthSessionRow,
): Promise<string> {
  if (userRow.bound_api_key && userRow.bound_api_key.length > 20) {
    return userRow.bound_api_key
  }
  const db = await getDb()
  const ensured = await withSub2AccessToken(authSession, (tk) =>
    ensureDedicatedApiKey(
      tk,
      userRow.bound_group_id ? Number(userRow.bound_group_id) : undefined,
    ),
  )
  await db.query(
    `UPDATE users
     SET bound_key_id = $2,
         bound_api_key = $3,
         bound_group_id = $4,
         bound_group_name = $5,
         bound_group_allows_image = $6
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
  userRow.bound_api_key = ensured.apiKey
  userRow.bound_group_allows_image = ensured.allowsImage
  return ensured.apiKey
}

async function runEphemeralGeneration(params: {
  task: EphemeralTaskState
  apiKey: string
  prompt: string
  model: string
  ratio: AspectRatioId
  count: number
  quality: ImageQualityId
  refImages: string[]
  retryTargetOutputId?: string
}) {
  const { task } = params
  let tickTimer: ReturnType<typeof setInterval> | null = null

  const updateProgress = (progress: number, stageText: string) => {
    task.status = 'running'
    task.progress = progress
    task.outputs = task.outputs.map((o, i) => {
      if (params.retryTargetOutputId && o.id !== params.retryTargetOutputId) {
        return o
      }
      if (o.status !== 'generating') return o
      return {
        ...o,
        progress: Math.min(95, progress + i * 3),
        stageText,
      }
    })
  }

  try {
    updateProgress(18, '解析构图与主体…')

    const refBufferObjs =
      params.refImages.length > 0
        ? await Promise.all(
            params.refImages.map((src) => resolveImageSourceToBuffer(src)),
          )
        : []

    const stages: Array<{ pct: number; label: string }> = [
      { pct: 32, label: '铺陈场景与空间层次…' },
      { pct: 46, label: '调配光影方向与明暗…' },
      { pct: 59, label: '刻画人物神态与材质…' },
      { pct: 70, label: '渲染胶片色彩与颗粒…' },
      { pct: 79, label: '精修边缘与细节质感…' },
      { pct: 85, label: '暗房定影冲印中…' },
      { pct: 89, label: '正在收尾高清画质…' },
      { pct: 92, label: '即将显影完成…' },
    ]
    let stepIdx = 0
    tickTimer = setInterval(() => {
      if (task.controller.signal.aborted) return
      const s = stages[Math.min(stepIdx, stages.length - 1)]
      stepIdx += 1
      updateProgress(s.pct, s.label)
    }, 2400)

    const upstreamItems = await callSub2ImageGeneration({
      apiKey: params.apiKey,
      prompt: params.prompt,
      model: params.model,
      n: params.retryTargetOutputId ? 1 : params.count,
      ratio: params.ratio,
      quality: params.quality,
      refImages: refBufferObjs,
      signal: task.controller.signal,
    })

    if (tickTimer) {
      clearInterval(tickTimer)
      tickTimer = null
    }
    updateProgress(96, '正在传输至本地浏览器缓存…')

    const encodedItems = await Promise.all(
      upstreamItems.map(async (item) => {
        let rawBuf: Buffer
        let hintMimeType: string | undefined
        if (item.b64) {
          rawBuf = Buffer.from(item.b64, 'base64')
        } else if (item.imageUrl) {
          const r = await resilientFetch(
            item.imageUrl,
            {
              signal: AbortSignal.timeout(45_000),
            },
            2,
          )
          if (!r.ok) {
            throw new Error(`拉取生成结果图失败 (HTTP ${r.status})`)
          }
          hintMimeType = r.headers
            .get('content-type')
            ?.split(';')[0]
            .trim()
          rawBuf = Buffer.from(await r.arrayBuffer())
        } else {
          throw new Error('生成结果缺少图片内容')
        }
        return encodeBufferToInMemoryWebpDataUrl(rawBuf, hintMimeType)
      }),
    )

    const readyOutputs: GeneratedOutput[] = encodedItems.map((enc, idx) => ({
      id:
        params.retryTargetOutputId ||
        `out-${task.id.slice(0, 8)}-${idx}`,
      status: 'ready',
      imageUrl: enc.dataUrl, // Delivered in-memory; frontend saves into IndexedDB Blob & replaces with blob:// URL
      workId: crypto.randomUUID(),
      publishedPostId: null,
      prompt: params.prompt,
      model: params.model,
      size: params.ratio,
    }))

    task.outputs = params.retryTargetOutputId
      ? task.outputs.map((o) =>
          o.id === params.retryTargetOutputId ? readyOutputs[0] : o,
        )
      : readyOutputs
    task.status = 'succeeded'
    task.progress = 100
  } catch (err) {
    if (tickTimer) {
      clearInterval(tickTimer)
      tickTimer = null
    }
    const rawMsg = (err as Error).message || '生成中断'
    if (isGroupMismatchError(rawMsg)) {
      const db = await getDb()
      await db
        .query(`UPDATE users SET bound_api_key = '' WHERE id = $1`, [
          task.userId,
        ])
        .catch(() => {})
    }
    const friendly = task.controller.signal.aborted
      ? '已取消本次生成'
      : humanizeGatewayError(rawMsg)

    task.status = task.controller.signal.aborted ? 'canceled' : 'failed'
    task.errorMessage = friendly
    task.outputs = task.outputs.map((o) => {
      if (params.retryTargetOutputId && o.id !== params.retryTargetOutputId) {
        return o
      }
      if (o.status !== 'generating') return o
      return {
        ...o,
        status: 'failed',
        errorMessage: friendly,
      }
    })
  }
}

imageRoutes.post('/images/tasks', async (c) => {
  const userRow = c.get('userRow')!
  const authSession = c.get('authSession')!

  if (!userRow.bound_group_allows_image) {
    return c.json(
      { error: '当前线路仅支持对话，请在「设置」中切换支持生图的线路' },
      400,
    )
  }

  const body = await c.req.json<{
    sessionId?: string
    prompt?: string
    displayText?: string
    refImages?: string[]
    model?: string
    ratio?: AspectRatioId
    count?: number
    quality?: ImageQualityId
    recipeSourceId?: string
  }>()

  const rawPrompt = (body.prompt || '').trim()
  const rawRefs = Array.isArray(body.refImages)
    ? body.refImages.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 4)
    : []
  if (!rawPrompt && rawRefs.length === 0) {
    return c.json({ error: '请输入画面描述或上传参考图' }, 400)
  }

  const apiKey = await ensureUserApiKey(userRow, authSession)
  const profile = serializeUserProfile(userRow)

  const model =
    body.model ||
    profile.preferences.defaultImageModel ||
    CONFIG.sub2apiDefaultImageModel
  const ratio: AspectRatioId =
    body.ratio || profile.preferences.defaultRatio || '3:4'
  const count = Math.min(4, Math.max(1, Math.round(Number(body.count) || 1)))
  const quality: ImageQualityId =
    body.quality || profile.preferences.defaultQuality || 'high'
  const displayText = (body.displayText || rawPrompt || '参考图创作').trim()
  const finalPrompt =
    rawPrompt || '保持参考图人物神态与构图，优化光影质感与细节表现'

  // Increment remix counter on public template or community post if applicable
  if (body.recipeSourceId?.startsWith('tpl-')) {
    const parsedId = Number(body.recipeSourceId.slice(4))
    if (Number.isFinite(parsedId) && parsedId > 0) {
      const db = await getDb()
      await db
        .query(
          `UPDATE templates SET remixes_count = remixes_count + 1 WHERE id = $1`,
          [parsedId],
        )
        .catch(() => {})
    }
  } else if (body.recipeSourceId && UUID_RE.test(body.recipeSourceId)) {
    const db = await getDb()
    await db
      .query(
        `UPDATE community_posts SET remixes_count = remixes_count + 1 WHERE id = $1`,
        [body.recipeSourceId],
      )
      .catch(() => {})
  }

  const sessionId = body.sessionId || `sess-${crypto.randomUUID()}`
  const userMessage: ChatMessageItem = {
    id: crypto.randomUUID(),
    role: 'user',
    text: displayText,
    createdAt: '刚刚',
  }

  const taskId = crypto.randomUUID()
  const pendingOutputs: GeneratedOutput[] = Array.from({ length: count }).map(
    (_, idx) => ({
      id: `out-${taskId.slice(0, 8)}-${idx}`,
      status: 'generating',
      progress: 18 + idx * 3,
      stageText: '解析构图与主体…',
      prompt: finalPrompt,
      model,
      size: ratio,
    }),
  )

  const assistantMessage: ChatMessageItem = {
    id: crypto.randomUUID(),
    role: 'assistant',
    text: '',
    outputs: pendingOutputs,
    createdAt: '刚刚',
  }

  const taskState: EphemeralTaskState = {
    id: taskId,
    userId: userRow.id,
    sessionId,
    messageId: assistantMessage.id,
    status: 'queued',
    progress: 18,
    outputs: pendingOutputs,
    controller: new AbortController(),
    createdAt: Date.now(),
  }
  ephemeralTasks.set(taskId, taskState)

  void runEphemeralGeneration({
    task: taskState,
    apiKey,
    prompt: finalPrompt,
    model,
    ratio,
    count,
    quality,
    refImages: rawRefs,
  })

  return c.json({
    taskId,
    sessionId,
    sessionTitle: displayText.slice(0, 22),
    userMessage,
    assistantMessage,
  })
})

imageRoutes.get('/images/tasks/:taskId', async (c) => {
  const userRow = c.get('userRow')!
  const taskId = c.req.param('taskId')
  const task = ephemeralTasks.get(taskId)

  if (!task || task.userId !== userRow.id) {
    return c.json({ error: '任务已过期或不存在' }, 404)
  }

  const isTerminal =
    task.status === 'succeeded' ||
    task.status === 'failed' ||
    task.status === 'canceled'
  if (isTerminal) {
    // Evict heavy base64 payload from server RAM shortly after client retrieves it
    setTimeout(() => {
      ephemeralTasks.delete(taskId)
    }, 30_000).unref?.()
  }

  return c.json({
    taskId: task.id,
    sessionId: task.sessionId,
    messageId: task.messageId,
    status: task.status,
    progress: task.progress,
    errorMessage: task.errorMessage,
    outputs: task.outputs,
    works: [],
  })
})

imageRoutes.post('/images/tasks/:taskId/cancel', async (c) => {
  const userRow = c.get('userRow')!
  const taskId = c.req.param('taskId')
  const task = ephemeralTasks.get(taskId)
  if (task && task.userId === userRow.id) {
    task.controller.abort()
    task.status = 'canceled'
    task.errorMessage = '已取消本次生成'
  }
  return c.json({ ok: true })
})

imageRoutes.post('/images/retry', async (c) => {
  const userRow = c.get('userRow')!
  const authSession = c.get('authSession')!

  const body = await c.req.json<{
    sessionId: string
    messageId: string
    outputId: string
    prompt?: string
    model?: string
    ratio?: AspectRatioId
    quality?: ImageQualityId
    refImages?: string[]
    currentOutputs?: GeneratedOutput[]
  }>()

  const apiKey = await ensureUserApiKey(userRow, authSession)
  const profile = serializeUserProfile(userRow)

  const prompt = (body.prompt || '高清质感影像创作').trim()
  const model = body.model || profile.preferences.defaultImageModel || CONFIG.sub2apiDefaultImageModel
  const ratio: AspectRatioId = body.ratio || '3:4'
  const quality: ImageQualityId = body.quality || profile.preferences.defaultQuality || 'high'
  const rawRefs = Array.isArray(body.refImages)
    ? body.refImages.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 4)
    : []

  const taskId = crypto.randomUUID()
  const baseOutputs: GeneratedOutput[] =
    Array.isArray(body.currentOutputs) && body.currentOutputs.length > 0
      ? body.currentOutputs.map((o) =>
          o.id === body.outputId
            ? {
                ...o,
                status: 'generating' as const,
                progress: 22,
                stageText: '重新显影中…',
                errorMessage: undefined,
              }
            : o,
        )
      : [
          {
            id: body.outputId,
            status: 'generating',
            progress: 22,
            stageText: '重新显影中…',
            prompt,
            model,
            size: ratio,
          },
        ]

  const taskState: EphemeralTaskState = {
    id: taskId,
    userId: userRow.id,
    sessionId: body.sessionId,
    messageId: body.messageId,
    status: 'queued',
    progress: 22,
    outputs: baseOutputs,
    controller: new AbortController(),
    createdAt: Date.now(),
  }
  ephemeralTasks.set(taskId, taskState)

  void runEphemeralGeneration({
    task: taskState,
    apiKey,
    prompt,
    model,
    ratio,
    count: 1,
    quality,
    refImages: rawRefs,
    retryTargetOutputId: body.outputId,
  })

  return c.json({ taskId, outputs: baseOutputs })
})

import crypto from 'node:crypto'
import { Hono } from 'hono'
import type {
  AspectRatioId,
  GeneratedOutput,
  ImageQualityId,
  WorkItem,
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
  decodeDataUrl,
  persistImageAsset,
  resolveImageSourceToBuffer,
} from '../storage/provider.js'
import {
  formatShortTime,
  serializeMessageRow,
  type DbMessageRow,
  type DbSessionRow,
} from './sessions.js'

export const imageRoutes = new Hono<{ Variables: AppVariables }>()

imageRoutes.use('/images/*', requireAuth)

const runningControllers = new Map<string, AbortController>()

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

async function normalizeReferenceUrls(rawRefs: string[]): Promise<string[]> {
  const out: string[] = []
  for (const src of rawRefs.slice(0, 4)) {
    const trimmed = String(src || '').trim()
    if (!trimmed) continue
    if (trimmed.startsWith('data:image/')) {
      const { buffer } = decodeDataUrl(trimmed)
      const saved = await persistImageAsset(buffer, 'refs')
      out.push(saved.url)
    } else {
      out.push(trimmed)
    }
  }
  return out
}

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

async function runGenerationTaskInBackground(params: {
  taskId: string
  userId: string
  apiKey: string
  autoSaveWorks: boolean
  sessionId: string
  assistantMessageId: string
  prompt: string
  model: string
  ratio: AspectRatioId
  count: number
  quality: ImageQualityId
  refImages: string[]
  templateId?: number | null
  retryTargetOutputId?: string
}) {
  const db = await getDb()
  const controller = new AbortController()
  runningControllers.set(params.taskId, controller)

  const updateProgress = async (progress: number, stageText: string) => {
    await db.query(
      `UPDATE generation_tasks SET status = 'running', progress = $2 WHERE id = $1`,
      [params.taskId, progress],
    )
    const msgRes = await db.query<DbMessageRow>(
      `SELECT * FROM chat_messages WHERE id = $1 LIMIT 1`,
      [params.assistantMessageId],
    )
    const currentOutputs: GeneratedOutput[] = Array.isArray(
      msgRes.rows[0]?.outputs_json,
    )
      ? msgRes.rows[0].outputs_json
      : []

    const nextOutputs = currentOutputs.map((o, i) => {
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
    await db.query(
      `UPDATE chat_messages SET outputs_json = $2::jsonb WHERE id = $1`,
      [params.assistantMessageId, JSON.stringify(nextOutputs)],
    )
  }

  let tickTimer: ReturnType<typeof setInterval> | null = null
  try {
    await updateProgress(18, '解析构图与主体…')

    let refBufferObj: { buffer: Buffer; mimeType: string } | undefined
    if (params.refImages.length > 0) {
      refBufferObj = await resolveImageSourceToBuffer(params.refImages[0])
    }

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
      if (controller.signal.aborted) return
      const s = stages[Math.min(stepIdx, stages.length - 1)]
      stepIdx += 1
      void updateProgress(s.pct, s.label).catch(() => {})
    }, 2400)

    const upstreamItems = await callSub2ImageGeneration({
      apiKey: params.apiKey,
      prompt: params.prompt,
      model: params.model,
      n: params.retryTargetOutputId ? 1 : params.count,
      ratio: params.ratio,
      quality: params.quality,
      refImage: refBufferObj,
      signal: controller.signal,
    })

    if (tickTimer) {
      clearInterval(tickTimer)
      tickTimer = null
    }
    await updateProgress(95, '高清成片显影保存中…')

    const persistedAssets = await Promise.all(
      upstreamItems.map(async (item) => {
        let rawBuf: Buffer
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
          rawBuf = Buffer.from(await r.arrayBuffer())
        } else {
          throw new Error('生成结果缺少图片内容')
        }
        return persistImageAsset(rawBuf, 'works')
      }),
    )

    const createdWorks: WorkItem[] = []
    const readyOutputs: GeneratedOutput[] = []

    for (let i = 0; i < persistedAssets.length; i++) {
      const asset = persistedAssets[i]
      let workId: string = crypto.randomUUID()

      if (params.autoSaveWorks) {
        const wIns = await db.query<{ id: string; created_at: Date }>(
          `INSERT INTO user_works (
             user_id, task_id, image_url, thumb_url, original_url,
             prompt, model, size, aspect_ratio, template_id
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           RETURNING id, created_at`,
          [
            params.userId,
            params.taskId,
            asset.url,
            asset.thumbUrl,
            params.refImages[0] || '',
            params.prompt,
            params.model,
            params.ratio,
            asset.aspectRatio,
            params.templateId || null,
          ],
        )
        workId = wIns.rows[0].id
        createdWorks.push({
          id: workId,
          imageUrl: asset.url,
          thumbUrl: asset.thumbUrl,
          originalUrl: params.refImages[0] || undefined,
          prompt: params.prompt,
          model: params.model,
          size: params.ratio,
          aspectRatio: asset.aspectRatio,
          templateId: params.templateId || undefined,
          publishedPostId: null,
          createdAt: formatShortTime(wIns.rows[0].created_at),
        })
      }

      readyOutputs.push({
        id:
          params.retryTargetOutputId ||
          `out-${params.taskId.slice(0, 8)}-${i}`,
        status: 'ready',
        imageUrl: asset.url,
        originalUrl: params.refImages[0] || undefined,
        workId,
        publishedPostId: null,
        prompt: params.prompt,
        model: params.model,
        size: params.ratio,
      })
    }

    // Update chat_messages outputs_json
    const msgRes = await db.query<DbMessageRow>(
      `SELECT * FROM chat_messages WHERE id = $1 LIMIT 1`,
      [params.assistantMessageId],
    )
    const prevOutputs: GeneratedOutput[] = Array.isArray(
      msgRes.rows[0]?.outputs_json,
    )
      ? msgRes.rows[0].outputs_json
      : []

    const finalOutputs = params.retryTargetOutputId
      ? prevOutputs.map((o) =>
          o.id === params.retryTargetOutputId ? readyOutputs[0] : o,
        )
      : readyOutputs

    await db.query(
      `UPDATE chat_messages SET outputs_json = $2::jsonb WHERE id = $1`,
      [params.assistantMessageId, JSON.stringify(finalOutputs)],
    )

    if (readyOutputs[0]?.imageUrl) {
      await db.query(
        `UPDATE chat_sessions SET cover_url = $2 WHERE id = $1`,
        [params.sessionId, readyOutputs[0].imageUrl],
      )
    }

    await db.query(
      `UPDATE generation_tasks
       SET status = 'succeeded', progress = 100, result_json = $2::jsonb
       WHERE id = $1`,
      [
        params.taskId,
        JSON.stringify({ outputs: finalOutputs, works: createdWorks }),
      ],
    )
  } catch (err) {
    if (tickTimer) {
      clearInterval(tickTimer)
      tickTimer = null
    }
    const rawMsg = (err as Error).message || '生成中断'
    if (isGroupMismatchError(rawMsg)) {
      await db
        .query(`UPDATE users SET bound_api_key = '' WHERE id = $1`, [
          params.userId,
        ])
        .catch(() => {})
    }
    const friendly = controller.signal.aborted
      ? '已取消生成'
      : humanizeGatewayError(rawMsg)

    const msgRes = await db.query<DbMessageRow>(
      `SELECT * FROM chat_messages WHERE id = $1 LIMIT 1`,
      [params.assistantMessageId],
    )
    const prevOutputs: GeneratedOutput[] = Array.isArray(
      msgRes.rows[0]?.outputs_json,
    )
      ? msgRes.rows[0].outputs_json
      : []

    const failedOutputs = prevOutputs.map((o) => {
      if (params.retryTargetOutputId && o.id !== params.retryTargetOutputId) {
        return o
      }
      if (o.status !== 'generating') return o
      return {
        ...o,
        status: 'failed' as const,
        errorMessage: friendly,
      }
    })

    await db.query(
      `UPDATE chat_messages SET outputs_json = $2::jsonb WHERE id = $1`,
      [params.assistantMessageId, JSON.stringify(failedOutputs)],
    )
    await db.query(
      `UPDATE generation_tasks
       SET status = $2, error_message = $3
       WHERE id = $1`,
      [
        params.taskId,
        controller.signal.aborted ? 'canceled' : 'failed',
        friendly,
      ],
    )
  } finally {
    runningControllers.delete(params.taskId)
  }
}

imageRoutes.post('/images/tasks', async (c) => {
  const userRow = c.get('userRow')!
  const authSession = c.get('authSession')!
  const db = await getDb()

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
  const rawRefs = Array.isArray(body.refImages) ? body.refImages : []
  if (!rawPrompt && rawRefs.length === 0) {
    return c.json({ error: '请输入画面描述或上传参考图' }, 400)
  }

  const apiKey = await ensureUserApiKey(userRow, authSession)
  const cleanRefs = await normalizeReferenceUrls(rawRefs)
  const profile = serializeUserProfile(userRow)

  const model = body.model || profile.preferences.defaultImageModel || CONFIG.sub2apiDefaultImageModel
  const ratio: AspectRatioId = body.ratio || profile.preferences.defaultRatio || '3:4'
  const count = Math.min(4, Math.max(1, Math.round(Number(body.count) || 1)))
  const quality: ImageQualityId = body.quality || profile.preferences.defaultQuality || 'high'
  const displayText = (body.displayText || rawPrompt || '参考图创作').trim()
  const finalPrompt = rawPrompt || '保持参考图人物神态与构图，优化光影质感与细节表现'

  // Resolve or create chat_sessions row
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
       VALUES ($1, 'image', $2)
       RETURNING *`,
      [userRow.id, displayText.slice(0, 22)],
    )
    sessionRow = ins.rows[0]
  } else if (sessionRow.message_count === 0) {
    const upd = await db.query<DbSessionRow>(
      `UPDATE chat_sessions SET title = $2 WHERE id = $1 RETURNING *`,
      [sessionRow.id, displayText.slice(0, 22)],
    )
    sessionRow = upd.rows[0]
  }

  // Parse templateId if recipeSourceId is tpl-12345 or community post UUID
  let templateId: number | null = null
  if (body.recipeSourceId?.startsWith('tpl-')) {
    const parsedId = Number(body.recipeSourceId.slice(4))
    if (Number.isFinite(parsedId) && parsedId > 0) {
      templateId = parsedId
      await db
        .query(
          `UPDATE templates SET remixes_count = remixes_count + 1 WHERE id = $1`,
          [templateId],
        )
        .catch(() => {})
    }
  } else if (body.recipeSourceId && UUID_RE.test(body.recipeSourceId)) {
    await db
      .query(
        `UPDATE community_posts SET remixes_count = remixes_count + 1 WHERE id = $1`,
        [body.recipeSourceId],
      )
      .catch(() => {})
  }

  // Insert user message
  const userMsgIns = await db.query<DbMessageRow>(
    `INSERT INTO chat_messages (session_id, role, text, ref_images_json)
     VALUES ($1, 'user', $2, $3::jsonb)
     RETURNING *`,
    [sessionRow.id, displayText, JSON.stringify(cleanRefs)],
  )

  const pendingOutputs: GeneratedOutput[] = Array.from({ length: count }).map(
    (_, idx) => ({
      id: `out-pending-${Date.now()}-${idx}`,
      status: 'generating',
      progress: 22 + idx * 4,
      stageText: '理解画面描述…',
      prompt: finalPrompt,
      model,
      size: ratio,
    }),
  )

  const assistantMsgIns = await db.query<DbMessageRow>(
    `INSERT INTO chat_messages (session_id, role, text, outputs_json)
     VALUES ($1, 'assistant', '', $2::jsonb)
     RETURNING *`,
    [sessionRow.id, JSON.stringify(pendingOutputs)],
  )

  const taskIns = await db.query<{ id: string }>(
    `INSERT INTO generation_tasks (
       user_id, session_id, message_id, status, progress, params_json
     ) VALUES ($1, $2, $3, 'queued', 22, $4::jsonb)
     RETURNING id`,
    [
      userRow.id,
      sessionRow.id,
      assistantMsgIns.rows[0].id,
      JSON.stringify({
        prompt: finalPrompt,
        refImages: cleanRefs,
        model,
        ratio,
        count,
        quality,
        templateId,
      }),
    ],
  )
  const taskId = taskIns.rows[0].id

  await db.query(
    `UPDATE chat_messages SET task_id = $2 WHERE id = $1`,
    [assistantMsgIns.rows[0].id, taskId],
  )
  await db.query(
    `UPDATE chat_sessions SET message_count = message_count + 2 WHERE id = $1`,
    [sessionRow.id],
  )

  void runGenerationTaskInBackground({
    taskId,
    userId: userRow.id,
    apiKey,
    autoSaveWorks: profile.preferences.autoSaveWorks,
    sessionId: sessionRow.id,
    assistantMessageId: assistantMsgIns.rows[0].id,
    prompt: finalPrompt,
    model,
    ratio,
    count,
    quality,
    refImages: cleanRefs,
    templateId,
  })

  return c.json(
    {
      taskId,
      sessionId: sessionRow.id,
      sessionTitle: sessionRow.title,
      userMessage: serializeMessageRow(userMsgIns.rows[0]),
      assistantMessage: serializeMessageRow(assistantMsgIns.rows[0]),
    },
    201,
  )
})

imageRoutes.get('/images/tasks/:taskId', async (c) => {
  const userRow = c.get('userRow')!
  const taskId = c.req.param('taskId')
  const db = await getDb()

  const taskRes = await db.query<{
    id: string
    session_id: string
    message_id: string
    status: string
    progress: number
    result_json: { outputs?: GeneratedOutput[]; works?: WorkItem[] }
    error_message: string
  }>(
    `SELECT id, session_id, message_id, status, progress, result_json, error_message
     FROM generation_tasks
     WHERE id = $1 AND user_id = $2 AND is_deleted = FALSE
     LIMIT 1`,
    [taskId, userRow.id],
  )

  const task = taskRes.rows[0]
  if (!task) {
    return c.json({ error: '任务不存在' }, 404)
  }

  const msgRes = await db.query<DbMessageRow>(
    `SELECT * FROM chat_messages WHERE id = $1 LIMIT 1`,
    [task.message_id],
  )
  const outputs = msgRes.rows[0]
    ? serializeMessageRow(msgRes.rows[0]).outputs || []
    : task.result_json?.outputs || []

  return c.json({
    taskId: task.id,
    sessionId: task.session_id,
    messageId: task.message_id,
    status: task.status,
    progress: task.progress,
    errorMessage: task.error_message || undefined,
    outputs,
    works: task.result_json?.works || [],
  })
})

imageRoutes.post('/images/tasks/:taskId/cancel', async (c) => {
  const userRow = c.get('userRow')!
  const taskId = c.req.param('taskId')
  const controller = runningControllers.get(taskId)
  if (controller) {
    controller.abort()
  } else {
    const db = await getDb()
    await db.query(
      `UPDATE generation_tasks SET status = 'canceled', error_message = '已取消生成'
       WHERE id = $1 AND user_id = $2 AND status IN ('queued', 'running')`,
      [taskId, userRow.id],
    )
  }
  return c.json({ ok: true })
})

imageRoutes.post('/images/retry', async (c) => {
  const userRow = c.get('userRow')!
  const authSession = c.get('authSession')!
  const db = await getDb()

  const body = await c.req.json<{
    sessionId: string
    messageId: string
    outputId: string
  }>()

  const msgRes = await db.query<DbMessageRow>(
    `SELECT m.*
     FROM chat_messages m
     JOIN chat_sessions s ON s.id = m.session_id
     WHERE m.id = $1 AND s.id = $2 AND s.user_id = $3 AND m.is_deleted = FALSE
     LIMIT 1`,
    [body.messageId, body.sessionId, userRow.id],
  )
  const msg = msgRes.rows[0]
  if (!msg) {
    return c.json({ error: '未找到需要重试的消息' }, 404)
  }

  const outputs: GeneratedOutput[] = Array.isArray(msg.outputs_json)
    ? msg.outputs_json
    : []
  const target = outputs.find((o) => o.id === body.outputId) || outputs[0]
  if (!target) {
    return c.json({ error: '未找到输出项' }, 404)
  }

  const apiKey = await ensureUserApiKey(userRow, authSession)
  const profile = serializeUserProfile(userRow)

  const updatedOutputs = outputs.map((o) =>
    o.id === target.id
      ? { ...o, status: 'generating' as const, progress: 26, stageText: '重新显影中…', errorMessage: undefined }
      : o,
  )
  await db.query(
    `UPDATE chat_messages SET outputs_json = $2::jsonb WHERE id = $1`,
    [msg.id, JSON.stringify(updatedOutputs)],
  )

  const prompt = target.prompt || '高清质感影像创作'
  const model = target.model || CONFIG.sub2apiDefaultImageModel
  const ratio = (target.size as AspectRatioId) || '3:4'
  const refs = target.originalUrl ? [target.originalUrl] : []

  const taskIns = await db.query<{ id: string }>(
    `INSERT INTO generation_tasks (user_id, session_id, message_id, status, progress, params_json)
     VALUES ($1, $2, $3, 'queued', 26, $4::jsonb)
     RETURNING id`,
    [
      userRow.id,
      body.sessionId,
      msg.id,
      JSON.stringify({ prompt, model, ratio, count: 1, refImages: refs }),
    ],
  )
  const taskId = taskIns.rows[0].id

  void runGenerationTaskInBackground({
    taskId,
    userId: userRow.id,
    apiKey,
    autoSaveWorks: profile.preferences.autoSaveWorks,
    sessionId: body.sessionId,
    assistantMessageId: msg.id,
    prompt,
    model,
    ratio,
    count: 1,
    quality: profile.preferences.defaultQuality,
    refImages: refs,
    retryTargetOutputId: target.id,
  })

  return c.json({ taskId, outputs: updatedOutputs })
})

import { Hono } from 'hono'
import type { UserPreferences } from '@guangxia/shared'
import { CONFIG } from '../config.js'
import { getDb } from '../db/client.js'
import { requireAuth, type AppVariables } from '../middleware/auth.js'
import {
  buildAccountSummary,
  serializeUserProfile,
  withSub2AccessToken,
  type UserRow,
} from '../services/authSession.js'
import {
  ensureDedicatedApiKey,
  fetchSub2Groups,
  fetchSub2UsageLogs,
  listSub2AvailableModels,
  redeemSub2Code,
  Sub2HttpError,
  switchSub2KeyGroup,
} from '../services/sub2api.js'
import { decodeDataUrl, persistImageAsset } from '../storage/provider.js'

export const accountRoutes = new Hono<{ Variables: AppVariables }>()

accountRoutes.use('/account/*', requireAuth)
accountRoutes.use('/profile*', requireAuth)
accountRoutes.use('/config/*', requireAuth)

accountRoutes.get('/account/summary', async (c) => {
  const userRow = c.get('userRow')!
  const session = c.get('authSession')!
  const summary = await buildAccountSummary(userRow, session)
  return c.json(summary)
})

accountRoutes.get('/account/logs', async (c) => {
  const session = c.get('authSession')!
  const page = Math.max(1, Number(c.req.query('page') || 1))
  const pageSize = Math.min(50, Math.max(5, Number(c.req.query('pageSize') || 30)))
  const items = await withSub2AccessToken(session, (tk) =>
    fetchSub2UsageLogs(tk, page, pageSize),
  )
  return c.json({ items })
})

accountRoutes.post('/account/redeem', async (c) => {
  const userRow = c.get('userRow')!
  const session = c.get('authSession')!
  const body = await c.req.json<{ code?: string }>().catch(() => ({} as { code?: string }))
  const code = (body.code || '').trim()
  if (!code) {
    return c.json({ error: '请输入卡密' }, 400)
  }

  try {
    const res = await withSub2AccessToken(session, (tk) => redeemSub2Code(tk, code))
    const summary = await buildAccountSummary(userRow, session).catch(() => null)
    return c.json({
      ok: true,
      message: res.message,
      addedCredits: res.addedCredits,
      account: summary,
    })
  } catch (err) {
    const status =
      err instanceof Sub2HttpError && err.status >= 400 && err.status < 500 ? 400 : 502
    return c.json({ error: (err as Error).message || '卡密兑换失败' }, status)
  }
})

accountRoutes.get('/profile', async (c) => {
  const userRow = c.get('userRow')!
  return c.json({ user: serializeUserProfile(userRow) })
})

accountRoutes.patch('/profile', async (c) => {
  const userRow = c.get('userRow')!
  const db = await getDb()
  const body = await c.req
    .json<{
      nickname?: string
      bio?: string
      avatarUrl?: string
      styleTags?: string[]
      preferences?: Partial<UserPreferences>
    }>()
    .catch(
      () =>
        ({} as {
          nickname?: string
          bio?: string
          avatarUrl?: string
          styleTags?: string[]
          preferences?: Partial<UserPreferences>
        }),
    )

  const currentProfile = serializeUserProfile(userRow)
  const nextNickname =
    body.nickname !== undefined ? body.nickname.trim().slice(0, 64) : userRow.nickname
  const nextBio =
    body.bio !== undefined ? body.bio.trim().slice(0, 240) : userRow.bio
  let nextAvatar =
    body.avatarUrl !== undefined ? body.avatarUrl.trim() : userRow.avatar_url

  if (nextAvatar.startsWith('data:image/')) {
    const { buffer } = decodeDataUrl(nextAvatar)
    const saved = await persistImageAsset(buffer, 'avatars')
    nextAvatar = saved.url
  }

  const nextTags = Array.isArray(body.styleTags)
    ? body.styleTags.map((t) => String(t).trim()).filter(Boolean).slice(0, 6)
    : currentProfile.styleTags

  const nextPrefs: UserPreferences = {
    ...currentProfile.preferences,
    ...(body.preferences || {}),
  }

  const upd = await db.query<UserRow>(
    `UPDATE users
     SET nickname = $2,
         bio = $3,
         avatar_url = $4,
         style_tags_json = $5::jsonb,
         preferences_json = $6::jsonb
     WHERE id = $1
     RETURNING *`,
    [
      userRow.id,
      nextNickname || currentProfile.nickname,
      nextBio,
      nextAvatar,
      JSON.stringify(nextTags),
      JSON.stringify(nextPrefs),
    ],
  )

  return c.json({ user: serializeUserProfile(upd.rows[0]) })
})

accountRoutes.post('/profile/avatar', async (c) => {
  const userRow = c.get('userRow')!
  const db = await getDb()
  const contentType = c.req.header('content-type') || ''

  let buffer: Buffer
  if (contentType.includes('multipart/form-data')) {
    const form = await c.req.formData()
    const file = form.get('file')
    if (!(file instanceof File)) {
      return c.json({ error: '请选择头像图片' }, 400)
    }
    buffer = Buffer.from(await file.arrayBuffer())
  } else {
    const body = await c.req.json<{ dataUrl?: string }>()
    if (!body.dataUrl) {
      return c.json({ error: '缺少头像数据' }, 400)
    }
    buffer = decodeDataUrl(body.dataUrl).buffer
  }

  const saved = await persistImageAsset(buffer, 'avatars')
  const upd = await db.query<UserRow>(
    `UPDATE users SET avatar_url = $2 WHERE id = $1 RETURNING *`,
    [userRow.id, saved.url],
  )

  return c.json({
    avatarUrl: saved.url,
    user: serializeUserProfile(upd.rows[0]),
  })
})

accountRoutes.get('/config/groups', async (c) => {
  const session = c.get('authSession')!
  const groups = await withSub2AccessToken(session, (tk) => fetchSub2Groups(tk))
  return c.json({ groups })
})

accountRoutes.put('/config/group', async (c) => {
  const userRow = c.get('userRow')!
  const session = c.get('authSession')!
  const db = await getDb()
  const body = await c.req.json<{ groupId?: number }>().catch(() => ({} as { groupId?: number }))
  const groupId = Number(body.groupId)
  if (!Number.isFinite(groupId) || groupId <= 0) {
    return c.json({ error: '无效的分组编号' }, 400)
  }

  const switched = await withSub2AccessToken(session, async (tk) => {
    let keyId = Number(userRow.bound_key_id || 0)
    if (!keyId) {
      const ensured = await ensureDedicatedApiKey(tk, groupId)
      keyId = ensured.keyId
    }
    return switchSub2KeyGroup(tk, keyId, groupId)
  })

  const upd = await db.query<UserRow>(
    `UPDATE users
     SET bound_key_id = $2,
         bound_api_key = $3,
         bound_group_id = $4,
         bound_group_name = $5,
         bound_group_allows_image = $6
     WHERE id = $1
     RETURNING *`,
    [
      userRow.id,
      switched.keyId,
      switched.apiKey,
      switched.groupId,
      switched.groupName,
      switched.allowsImage,
    ],
  )

  const modelLists = await listSub2AvailableModels(switched.apiKey)
  return c.json({
    user: serializeUserProfile(upd.rows[0]),
    groups: switched.groups,
    availableImageModels: modelLists.imageModels,
    availableChatModels: modelLists.chatModels,
  })
})

accountRoutes.post('/config/sync-key', async (c) => {
  const userRow = c.get('userRow')!
  const session = c.get('authSession')!
  const db = await getDb()

  const synced = await withSub2AccessToken(session, (tk) =>
    ensureDedicatedApiKey(
      tk,
      userRow.bound_group_id ? Number(userRow.bound_group_id) : undefined,
    ),
  )

  const upd = await db.query<UserRow>(
    `UPDATE users
     SET bound_key_id = $2,
         bound_api_key = $3,
         bound_group_id = $4,
         bound_group_name = $5,
         bound_group_allows_image = $6
     WHERE id = $1
     RETURNING *`,
    [
      userRow.id,
      synced.keyId,
      synced.apiKey,
      synced.groupId,
      synced.groupName,
      synced.allowsImage,
    ],
  )

  const modelLists = await listSub2AvailableModels(synced.apiKey)
  return c.json({
    user: serializeUserProfile(upd.rows[0]),
    groups: synced.groups,
    availableImageModels: modelLists.imageModels,
    availableChatModels: modelLists.chatModels,
  })
})

accountRoutes.get('/config/models', async (c) => {
  const userRow = c.get('userRow')!
  const modelLists = userRow.bound_api_key
    ? await listSub2AvailableModels(userRow.bound_api_key)
    : {
        imageModels: [CONFIG.sub2apiDefaultImageModel],
        chatModels: [CONFIG.sub2apiDefaultChatModel],
      }
  return c.json({
    models: modelLists.imageModels,
    imageModels: modelLists.imageModels,
    chatModels: modelLists.chatModels,
  })
})

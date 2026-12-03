import crypto from 'node:crypto'
import type {
  AccountSummary,
  Sub2GroupItem,
  UserPreferences,
  UserProfile,
} from '@guangxia/shared'
import { CONFIG } from '../config.js'
import { getDb } from '../db/client.js'
import {
  ensureDedicatedApiKey,
  fetchSub2Me,
  fetchSub2UsageSummary,
  maskApiKey,
  refreshSub2Tokens,
  Sub2HttpError,
  usdToPoints,
  type Sub2AuthPayload,
} from './sub2api.js'

export interface UserRow {
  id: string
  sub2api_user_id: number | string
  email: string
  nickname: string
  avatar_url: string
  bio: string
  style_tags_json: string[]
  role: 'user' | 'admin'
  status: string
  preferences_json: UserPreferences
  bound_key_id: number | string | null
  bound_api_key: string
  bound_group_id: number | string | null
  bound_group_name: string
  bound_group_allows_image: boolean
}

export interface AuthSessionRow {
  session_id: string
  user_id: string
  sub2_access_token: string
  sub2_refresh_token: string
  sub2_expires_at: string | Date | null
  expires_at: string | Date
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex')
}

export function serializeUserProfile(row: UserRow): UserProfile {
  const defaultPrefs: UserPreferences = {
    defaultImageModel: CONFIG.sub2apiDefaultImageModel,
    defaultChatModel: CONFIG.sub2apiDefaultChatModel,
    defaultRatio: '3:4',
    defaultQuality: 'high',
    defaultCount: 1,
    autoSaveWorks: true,
    watermarkFreeDownload: true,
  }
  const prefs = {
    ...defaultPrefs,
    ...(row.preferences_json || {}),
  }

  return {
    id: row.id,
    sub2apiUserId: Number(row.sub2api_user_id),
    email: row.email,
    nickname: row.nickname || row.email.split('@')[0] || '光匣创作者',
    avatarUrl: row.avatar_url || '/icon.svg',
    bio: row.bio || '',
    styleTags: Array.isArray(row.style_tags_json) ? row.style_tags_json : [],
    role: row.role === 'admin' ? 'admin' : 'user',
    preferences: prefs,
    boundKeyName: CONFIG.sub2apiAppKeyName,
    boundKeyMasked: maskApiKey(row.bound_api_key),
    boundGroupId: Number(row.bound_group_id || CONFIG.sub2apiDefaultGroupId),
    boundGroupName: row.bound_group_name || CONFIG.sub2apiDefaultGroupName,
    boundGroupAllowsImage: Boolean(row.bound_group_allows_image ?? true),
  }
}

export async function establishSessionFromSub2Auth(input: {
  auth: Sub2AuthPayload
  email: string
}): Promise<{
  rawToken: string
  apiKey: string
  user: UserProfile
  account: AccountSummary
  groups: Sub2GroupItem[]
}> {
  const db = await getDb()
  const sub2User = input.auth.user
  const cleanEmail = (sub2User?.email || input.email).trim().toLowerCase()
  const fallbackNickname =
    sub2User?.username?.trim() || cleanEmail.split('@')[0] || '光匣创作者'
  const fallbackAvatar = '/icon.svg'

  const existingRes = await db.query<UserRow>(
    `SELECT * FROM users WHERE sub2api_user_id = $1 AND is_deleted = FALSE LIMIT 1`,
    [sub2User.id],
  )

  const preferredGroupId = existingRes.rows[0]?.bound_group_id
    ? Number(existingRes.rows[0].bound_group_id)
    : undefined

  // Ensure dedicated "光匣" API key on Sub2API
  const keyMeta = await ensureDedicatedApiKey(
    input.auth.access_token,
    preferredGroupId,
  )

  let userRow: UserRow
  if (existingRes.rows[0]) {
    const upd = await db.query<UserRow>(
      `UPDATE users
       SET email = $2,
           bound_key_id = $3,
           bound_api_key = $4,
           bound_group_id = $5,
           bound_group_name = $6,
           bound_group_allows_image = $7,
           last_login_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        existingRes.rows[0].id,
        cleanEmail,
        keyMeta.keyId,
        keyMeta.apiKey,
        keyMeta.groupId,
        keyMeta.groupName,
        keyMeta.allowsImage,
      ],
    )
    userRow = upd.rows[0]
  } else {
    const ins = await db.query<UserRow>(
      `INSERT INTO users (
         sub2api_user_id, email, nickname, avatar_url, bio, style_tags_json,
         bound_key_id, bound_api_key, bound_group_id, bound_group_name,
         bound_group_allows_image, last_login_at
       ) VALUES ($1, $2, $3, $4, '用光影记录日常灵感', '["人像写真","复古胶片"]'::jsonb, $5, $6, $7, $8, $9, NOW())
       RETURNING *`,
      [
        sub2User.id,
        cleanEmail,
        fallbackNickname,
        fallbackAvatar,
        keyMeta.keyId,
        keyMeta.apiKey,
        keyMeta.groupId,
        keyMeta.groupName,
        keyMeta.allowsImage,
      ],
    )
    userRow = ins.rows[0]
  }

  const rawToken = `gxs_${crypto.randomBytes(32).toString('hex')}`
  const tokenHash = hashSessionToken(rawToken)
  const sub2ExpiresAt = input.auth.expires_in
    ? new Date(Date.now() + Number(input.auth.expires_in) * 1000).toISOString()
    : null
  const sessionExpiresAt = new Date(
    Date.now() + CONFIG.sessionMaxAgeSec * 1000,
  ).toISOString()

  await db.query(
    `INSERT INTO user_auth_sessions (
       user_id, token_hash, sub2_access_token, sub2_refresh_token, sub2_expires_at, expires_at
     ) VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      userRow.id,
      tokenHash,
      input.auth.access_token,
      input.auth.refresh_token || '',
      sub2ExpiresAt,
      sessionExpiresAt,
    ],
  )

  const usage = await fetchSub2UsageSummary(input.auth.access_token).catch(
    () => ({ usageCount: 0, totalCostCredits: 0 }),
  )

  const user = serializeUserProfile(userRow)
  const account: AccountSummary = {
    creditsBalance: usdToPoints(Number(sub2User.balance) || 0),
    usageCount: usage.usageCount,
    totalCostCredits: usage.totalCostCredits,
    groupId: user.boundGroupId,
    groupName: user.boundGroupName,
    allowsImage: user.boundGroupAllowsImage,
  }

  return {
    rawToken,
    apiKey: keyMeta.apiKey,
    user,
    account,
    groups: keyMeta.groups,
  }
}

export async function findAuthByRawToken(rawToken: string): Promise<{
  userRow: UserRow
  session: AuthSessionRow
} | null> {
  if (!rawToken) return null
  const db = await getDb()
  const tokenHash = hashSessionToken(rawToken)
  const res = await db.query<UserRow & AuthSessionRow>(
    `SELECT
       u.*,
       s.id AS session_id,
       s.user_id,
       s.sub2_access_token,
       s.sub2_refresh_token,
       s.sub2_expires_at,
       s.expires_at
     FROM user_auth_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1
       AND s.is_deleted = FALSE
       AND u.is_deleted = FALSE
       AND s.expires_at > NOW()
     LIMIT 1`,
    [tokenHash],
  )
  if (!res.rows[0]) return null
  return {
    userRow: res.rows[0],
    session: {
      session_id: res.rows[0].session_id,
      user_id: res.rows[0].user_id,
      sub2_access_token: res.rows[0].sub2_access_token,
      sub2_refresh_token: res.rows[0].sub2_refresh_token,
      sub2_expires_at: res.rows[0].sub2_expires_at,
      expires_at: res.rows[0].expires_at,
    },
  }
}

/**
 * Runs an authenticated Sub2API call with automatic access_token rotation if
 * expired or if Sub2API responds with HTTP 401.
 */
export async function withSub2AccessToken<T>(
  session: AuthSessionRow,
  fn: (accessToken: string) => Promise<T>,
): Promise<T> {
  const db = await getDb()
  let token = session.sub2_access_token
  const expMs = session.sub2_expires_at
    ? new Date(session.sub2_expires_at).getTime()
    : 0

  const rotate = async (): Promise<string> => {
    if (!session.sub2_refresh_token) {
      throw new Sub2HttpError(401, '登录状态已过期，请重新登录')
    }
    const refreshed = await refreshSub2Tokens(session.sub2_refresh_token)
    const nextExp = refreshed.expires_in
      ? new Date(Date.now() + refreshed.expires_in * 1000).toISOString()
      : null
    await db.query(
      `UPDATE user_auth_sessions
       SET sub2_access_token = $2,
           sub2_refresh_token = $3,
           sub2_expires_at = $4
       WHERE id = $1`,
      [
        session.session_id,
        refreshed.access_token,
        refreshed.refresh_token,
        nextExp,
      ],
    )
    session.sub2_access_token = refreshed.access_token
    session.sub2_refresh_token = refreshed.refresh_token
    session.sub2_expires_at = nextExp
    return refreshed.access_token
  }

  if (expMs > 0 && expMs - 60_000 < Date.now() && session.sub2_refresh_token) {
    try {
      token = await rotate()
    } catch {
      // Keep existing token if network blip
    }
  }

  try {
    return await fn(token)
  } catch (err) {
    if (
      err instanceof Sub2HttpError &&
      err.status === 401 &&
      session.sub2_refresh_token
    ) {
      const nextToken = await rotate()
      return await fn(nextToken)
    }
    throw err
  }
}

export async function buildAccountSummary(
  userRow: UserRow,
  session: AuthSessionRow,
): Promise<AccountSummary> {
  const [me, usage] = await Promise.all([
    withSub2AccessToken(session, (tk) => fetchSub2Me(tk)),
    withSub2AccessToken(session, (tk) => fetchSub2UsageSummary(tk)).catch(
      () => ({ usageCount: 0, totalCostCredits: 0 }),
    ),
  ])

  return {
    creditsBalance: usdToPoints(Number(me.balance) || 0),
    usageCount: usage.usageCount,
    totalCostCredits: usage.totalCostCredits,
    groupId: Number(userRow.bound_group_id || CONFIG.sub2apiDefaultGroupId),
    groupName: userRow.bound_group_name || CONFIG.sub2apiDefaultGroupName,
    allowsImage: Boolean(userRow.bound_group_allows_image ?? true),
  }
}

export async function revokeSessionByRawToken(rawToken: string): Promise<void> {
  if (!rawToken) return
  const db = await getDb()
  const tokenHash = hashSessionToken(rawToken)
  await db.query(
    `UPDATE user_auth_sessions
     SET is_deleted = TRUE, deleted_at = NOW()
     WHERE token_hash = $1 AND is_deleted = FALSE`,
    [tokenHash],
  )
}

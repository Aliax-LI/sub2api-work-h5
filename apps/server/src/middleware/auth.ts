import type { Context, Next } from 'hono'
import { getCookie } from 'hono/cookie'
import { CONFIG } from '../config.js'
import {
  findAuthByRawToken,
  type AuthSessionRow,
  type UserRow,
} from '../services/authSession.js'

export interface AppVariables {
  userRow?: UserRow
  authSession?: AuthSessionRow
  rawSessionToken?: string
}

export function extractSessionToken(c: Context): string {
  const authHeader = c.req.header('authorization') || ''
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim()
    if (bearer) return bearer
  }
  return getCookie(c, CONFIG.sessionCookieName) || ''
}

export async function optionalAuth(
  c: Context<{ Variables: AppVariables }>,
  next: Next,
) {
  const rawToken = extractSessionToken(c)
  if (rawToken) {
    const found = await findAuthByRawToken(rawToken).catch(() => null)
    if (found) {
      c.set('userRow', found.userRow)
      c.set('authSession', found.session)
      c.set('rawSessionToken', rawToken)
    }
  }
  await next()
}

export async function requireAuth(
  c: Context<{ Variables: AppVariables }>,
  next: Next,
) {
  const rawToken = extractSessionToken(c)
  if (!rawToken) {
    return c.json({ error: '请先登录账号', code: 'UNAUTHORIZED' }, 401)
  }
  const found = await findAuthByRawToken(rawToken)
  if (!found) {
    return c.json({ error: '登录已过期，请重新登录', code: 'UNAUTHORIZED' }, 401)
  }
  c.set('userRow', found.userRow)
  c.set('authSession', found.session)
  c.set('rawSessionToken', rawToken)
  await next()
}

import { Hono } from 'hono'
import { deleteCookie, setCookie } from 'hono/cookie'
import { CONFIG } from '../config.js'
import { optionalAuth, requireAuth, type AppVariables } from '../middleware/auth.js'
import {
  buildAccountSummary,
  establishSessionFromSub2Auth,
  revokeSessionByRawToken,
  serializeUserProfile,
  withSub2AccessToken,
} from '../services/authSession.js'
import {
  fetchSub2Groups,
  getPublicSettings,
  listSub2AvailableModels,
  loginSub2User,
  registerSub2User,
  sendVerifyCode,
  Sub2HttpError,
} from '../services/sub2api.js'

export const authRoutes = new Hono<{ Variables: AppVariables }>()

const sessionMetaCache = new Map<
  string,
  {
    account: Awaited<ReturnType<typeof buildAccountSummary>>
    groups: Awaited<ReturnType<typeof fetchSub2Groups>>
    imageModels: string[]
    chatModels: string[]
    updatedAt: number
  }
>()

function writeSessionCookie(c: Parameters<typeof setCookie>[0], rawToken: string) {
  const forwardedProto = (c.req.header('x-forwarded-proto') || '')
    .split(',')[0]
    .trim()
  const isHttps =
    forwardedProto === 'https' || c.req.url.startsWith('https://')
  setCookie(c, CONFIG.sessionCookieName, rawToken, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps,
    maxAge: CONFIG.sessionMaxAgeSec,
  })
}

authRoutes.get('/public-settings', async (c) => {
  try {
    const settings = await getPublicSettings()
    return c.json({
      registrationEnabled: Boolean(settings.registration_enabled ?? true),
      emailVerifyEnabled: Boolean(settings.email_verify_enabled ?? true),
      promoCodeEnabled: Boolean(settings.promo_code_enabled ?? true),
      siteName: settings.site_name || '光匣',
    })
  } catch {
    return c.json({
      registrationEnabled: true,
      emailVerifyEnabled: true,
      promoCodeEnabled: true,
      siteName: '光匣',
    })
  }
})

authRoutes.post('/send-verify-code', async (c) => {
  const body = await c.req.json<{ email?: string }>().catch(() => ({} as { email?: string }))
  const email = (body.email || '').trim()
  if (!email || !email.includes('@')) {
    return c.json({ error: '请输入有效的邮箱地址' }, 400)
  }
  try {
    const res = await sendVerifyCode(email)
    return c.json({ ok: true, countdown: res?.countdown || 60 })
  } catch (err) {
    const status = err instanceof Sub2HttpError && err.status >= 400 && err.status < 500 ? 400 : 502
    return c.json({ error: (err as Error).message || '验证码发送失败' }, status)
  }
})

authRoutes.post('/login', async (c) => {
  const body = await c.req
    .json<{ email?: string; password?: string }>()
    .catch(() => ({} as { email?: string; password?: string }))
  const email = (body.email || '').trim()
  const password = body.password || ''

  if (!email || !password) {
    return c.json({ error: '请输入邮箱与密码' }, 400)
  }

  try {
    const sub2Auth = await loginSub2User(email, password)
    const established = await establishSessionFromSub2Auth({ auth: sub2Auth, email })
    writeSessionCookie(c, established.rawToken)

    const modelLists = await listSub2AvailableModels(
      established.apiKey,
    ).catch(() => ({
      imageModels: [CONFIG.sub2apiDefaultImageModel],
      chatModels: [CONFIG.sub2apiDefaultChatModel],
    }))

    return c.json({
      token: established.rawToken,
      user: established.user,
      account: established.account,
      groups: established.groups,
      availableImageModels: modelLists.imageModels,
      availableChatModels: modelLists.chatModels,
    })
  } catch (err) {
    const status =
      err instanceof Sub2HttpError && err.status >= 400 && err.status < 500 ? 400 : 502
    return c.json({ error: (err as Error).message || '登录失败' }, status)
  }
})

authRoutes.post('/register', async (c) => {
  const body = await c.req
    .json<{ email?: string; password?: string; verifyCode?: string }>()
    .catch(() => ({} as { email?: string; password?: string; verifyCode?: string }))
  const email = (body.email || '').trim()
  const password = body.password || ''
  const verifyCode = (body.verifyCode || '').trim()

  if (!email || !email.includes('@')) {
    return c.json({ error: '请输入有效的邮箱地址' }, 400)
  }
  if (password.length < 6) {
    return c.json({ error: '密码长度至少 6 位' }, 400)
  }

  try {
    const sub2Auth = await registerSub2User(email, password, verifyCode)
    const established = await establishSessionFromSub2Auth({ auth: sub2Auth, email })
    writeSessionCookie(c, established.rawToken)

    return c.json({
      token: established.rawToken,
      user: established.user,
      account: established.account,
      groups: established.groups,
    })
  } catch (err) {
    const status =
      err instanceof Sub2HttpError && err.status >= 400 && err.status < 500 ? 400 : 502
    return c.json({ error: (err as Error).message || '注册失败' }, status)
  }
})

authRoutes.get('/session', optionalAuth, async (c) => {
  const userRow = c.get('userRow')
  const session = c.get('authSession')
  if (!userRow || !session) {
    return c.json({ loggedIn: false })
  }

  const cached = sessionMetaCache.get(userRow.id)
  if (cached && Date.now() - cached.updatedAt < 60_000) {
    return c.json({
      loggedIn: true,
      user: serializeUserProfile(userRow),
      account: cached.account,
      groups: cached.groups,
      availableImageModels: cached.imageModels,
      availableChatModels: cached.chatModels,
    })
  }

  try {
    // Reuse a single warm TLS keep-alive connection instead of 4 parallel handshakes
    const account = await buildAccountSummary(userRow, session)
    const groups = await withSub2AccessToken(session, (tk) =>
      fetchSub2Groups(tk),
    ).catch(() => cached?.groups || [])
    const modelLists = userRow.bound_api_key
      ? await listSub2AvailableModels(userRow.bound_api_key).catch(() => ({
          imageModels: cached?.imageModels || [CONFIG.sub2apiDefaultImageModel],
          chatModels: cached?.chatModels || [CONFIG.sub2apiDefaultChatModel],
        }))
      : {
          imageModels: [CONFIG.sub2apiDefaultImageModel],
          chatModels: [CONFIG.sub2apiDefaultChatModel],
        }

    sessionMetaCache.set(userRow.id, {
      account,
      groups,
      imageModels: modelLists.imageModels,
      chatModels: modelLists.chatModels,
      updatedAt: Date.now(),
    })

    return c.json({
      loggedIn: true,
      user: serializeUserProfile(userRow),
      account,
      groups,
      availableImageModels: modelLists.imageModels,
      availableChatModels: modelLists.chatModels,
    })
  } catch (err) {
    if (err instanceof Sub2HttpError && err.status === 401) {
      deleteCookie(c, CONFIG.sessionCookieName, { path: '/' })
      return c.json({ loggedIn: false })
    }
    return c.json({
      loggedIn: true,
      user: serializeUserProfile(userRow),
      account: {
        creditsBalance: 0,
        usageCount: 0,
        totalCostCredits: 0,
        groupId: Number(userRow.bound_group_id || CONFIG.sub2apiDefaultGroupId),
        groupName: userRow.bound_group_name || CONFIG.sub2apiDefaultGroupName,
        allowsImage: Boolean(userRow.bound_group_allows_image ?? true),
      },
      groups: [],
      availableImageModels: [CONFIG.sub2apiDefaultImageModel],
      availableChatModels: [CONFIG.sub2apiDefaultChatModel],
    })
  }
})

authRoutes.post('/logout', optionalAuth, async (c) => {
  const rawToken = c.get('rawSessionToken')
  if (rawToken) {
    await revokeSessionByRawToken(rawToken).catch(() => {})
  }
  deleteCookie(c, CONFIG.sessionCookieName, { path: '/' })
  return c.json({ ok: true })
})

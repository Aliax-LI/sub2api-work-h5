import crypto from 'node:crypto'
import tls from 'node:tls'

tls.DEFAULT_ECDH_CURVE = 'X25519:P-256:P-384'
import type {
  AspectRatioId,
  PromptRecipe,
  Sub2GroupItem,
  UsageLogRecord,
} from '@guangxia/shared'
import { ASPECT_RATIOS } from '@guangxia/shared'
import { CONFIG } from '../config.js'

export const USD_TO_POINTS = 100

export function usdToPoints(usd: number): number {
  if (!Number.isFinite(usd)) return 0
  return Math.round(usd * USD_TO_POINTS * 100) / 100
}

export class Sub2HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

interface Sub2Envelope<T> {
  code?: number
  message?: string
  reason?: string
  data?: T
  error?: { message?: string }
}

export interface Sub2User {
  id: number
  username: string
  email: string
  balance: number
  frozen_balance?: number
  status: string
}

export interface Sub2AuthPayload {
  access_token: string
  refresh_token?: string
  expires_in?: number
  user: Sub2User
}

export interface Sub2RefreshPayload {
  access_token: string
  refresh_token: string
  expires_in: number
}

export interface Sub2GroupRaw {
  id: number
  name: string
  platform?: string
  rate_multiplier?: number
  status?: string
  allow_image_generation?: boolean
}

export interface Sub2ApiKeyRow {
  id: number
  key: string
  name: string
  status: string
  group_id?: number
  group?: {
    id?: number
    name?: string
    status?: string
    allow_image_generation?: boolean
  } | null
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isTransientNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  if (err.name === 'AbortError' || err.name === 'TimeoutError') return false
  const msg = `${err.message} ${String((err as { cause?: unknown }).cause || '')}`
  return /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket disconnected|UND_ERR_SOCKET/i.test(
    msg,
  )
}

export async function resilientFetch(
  url: string,
  init: RequestInit,
  maxRetries = 3,
): Promise<Response> {
  let lastErr: unknown
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (init.signal?.aborted) {
      throw init.signal.reason || new Error('Aborted')
    }
    try {
      return await fetch(url, init)
    } catch (err) {
      lastErr = err
      if (attempt < maxRetries && isTransientNetworkError(err)) {
        await sleep(320 * (attempt + 1))
        continue
      }
      throw err
    }
  }
  throw lastErr
}

async function sub2Request<T>(opts: {
  url: string
  method?: string
  body?: unknown
  accessToken?: string
  apiKey?: string
  baseUrl?: string
  rawResponse?: boolean
  timeoutMs?: number
}): Promise<T> {
  const base = opts.baseUrl ?? CONFIG.sub2apiApiV1
  const headers: Record<string, string> = {
    Accept: 'application/json',
  }
  if (opts.body !== undefined && !(opts.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
  }
  if (opts.apiKey) {
    headers.Authorization = `Bearer ${opts.apiKey}`
  } else if (opts.accessToken) {
    headers.Authorization = `Bearer ${opts.accessToken}`
  }

  const res = await resilientFetch(`${base}${opts.url}`, {
    method: opts.method || 'GET',
    headers,
    body:
      opts.body === undefined
        ? undefined
        : opts.body instanceof FormData
          ? opts.body
          : JSON.stringify(opts.body),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
  })

  const text = await res.text()
  let parsed: unknown = null
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = text
    }
  }

  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    if (parsed && typeof parsed === 'object') {
      const env = parsed as Sub2Envelope<unknown>
      msg = env.message || env.reason || env.error?.message || msg
    } else if (typeof parsed === 'string' && parsed.trim()) {
      msg = parsed.slice(0, 160)
    }
    throw new Sub2HttpError(res.status, msg)
  }

  if (opts.rawResponse) {
    return parsed as T
  }

  if (parsed && typeof parsed === 'object' && 'code' in parsed) {
    const env = parsed as Sub2Envelope<T>
    if (env.code !== 0) {
      throw new Sub2HttpError(
        400,
        env.message || env.reason || `错误码 ${env.code}`,
      )
    }
    return env.data as T
  }

  return parsed as T
}

export async function getPublicSettings() {
  return sub2Request<{
    registration_enabled: boolean
    email_verify_enabled: boolean
    promo_code_enabled?: boolean
    site_name?: string
  }>({
    url: '/settings/public',
  })
}

export async function sendVerifyCode(email: string) {
  return sub2Request<{ countdown?: number }>({
    url: '/auth/send-verify-code',
    method: 'POST',
    body: { email: email.trim() },
  })
}

export async function loginSub2User(
  email: string,
  password: string,
): Promise<Sub2AuthPayload> {
  return sub2Request<Sub2AuthPayload>({
    url: '/auth/login',
    method: 'POST',
    body: { email: email.trim(), password },
  })
}

export async function registerSub2User(
  email: string,
  password: string,
  verifyCode: string,
): Promise<Sub2AuthPayload> {
  return sub2Request<Sub2AuthPayload>({
    url: '/auth/register',
    method: 'POST',
    body: {
      email: email.trim(),
      password,
      verify_code: verifyCode.trim(),
    },
  })
}

export async function refreshSub2Tokens(
  refreshToken: string,
): Promise<Sub2RefreshPayload> {
  return sub2Request<Sub2RefreshPayload>({
    url: '/auth/refresh',
    method: 'POST',
    body: { refresh_token: refreshToken },
  })
}

export async function fetchSub2Me(accessToken: string): Promise<Sub2User> {
  return sub2Request<Sub2User>({
    url: '/auth/me',
    accessToken,
  })
}

export async function fetchSub2Groups(
  accessToken: string,
): Promise<Sub2GroupItem[]> {
  const list = await sub2Request<Sub2GroupRaw[]>({
    url: '/groups/available',
    accessToken,
  })
  return (Array.isArray(list) ? list : [])
    .filter((g) => g && g.id && (!g.status || g.status === 'active'))
    .map((g) => ({
      id: Number(g.id),
      name: g.name || `分组 #${g.id}`,
      platform: g.platform || (g.allow_image_generation ? '支持生图与对话' : '仅对话通道'),
      rateMultiplier: Number(g.rate_multiplier ?? 1),
      allowImageGeneration: Boolean(g.allow_image_generation ?? g.id === CONFIG.sub2apiDefaultGroupId),
    }))
}

function isFullApiKey(key?: string): boolean {
  return Boolean(key && key.length > 20 && !key.includes('***') && !key.includes('…'))
}

export function maskApiKey(key?: string): string {
  if (!key) return '未绑定'
  if (key.length <= 10) return '****'
  return `${key.slice(0, 7)}…${key.slice(-4)}`
}

export async function ensureDedicatedApiKey(
  accessToken: string,
  preferredGroupId?: number,
): Promise<{
  keyId: number
  apiKey: string
  keyName: string
  groupId: number
  groupName: string
  allowsImage: boolean
  groups: Sub2GroupItem[]
}> {
  const groups = await fetchSub2Groups(accessToken).catch(() => [] as Sub2GroupItem[])

  const resolveGroupMeta = (gid?: number, nestedName?: string, nestedAllow?: boolean) => {
    const id = Number(gid || preferredGroupId || CONFIG.sub2apiDefaultGroupId)
    const found = groups.find((g) => g.id === id)
    return {
      groupId: id,
      groupName:
        found?.name ||
        nestedName ||
        (id === CONFIG.sub2apiDefaultGroupId
          ? CONFIG.sub2apiDefaultGroupName
          : `分组 #${id}`),
      allowsImage:
        found !== undefined
          ? found.allowImageGeneration
          : nestedAllow !== undefined
            ? Boolean(nestedAllow)
            : id === CONFIG.sub2apiDefaultGroupId,
    }
  }

  const list = await sub2Request<{ items?: Sub2ApiKeyRow[]; total?: number }>({
    url: '/keys?page=1&page_size=50',
    accessToken,
  })
  const items = list?.items || []
  const dedicated = items.find(
    (k) =>
      k.name === CONFIG.sub2apiAppKeyName &&
      k.status === 'active' &&
      isFullApiKey(k.key),
  )

  if (dedicated) {
    const meta = resolveGroupMeta(
      dedicated.group_id ?? dedicated.group?.id,
      dedicated.group?.name,
      dedicated.group?.allow_image_generation,
    )
    return {
      keyId: dedicated.id,
      apiKey: dedicated.key,
      keyName: dedicated.name || CONFIG.sub2apiAppKeyName,
      ...meta,
      groups,
    }
  }

  const targetGid =
    preferredGroupId ||
    groups.find((g) => g.id === CONFIG.sub2apiDefaultGroupId)?.id ||
    groups.find((g) => g.allowImageGeneration)?.id ||
    CONFIG.sub2apiDefaultGroupId

  const created = await sub2Request<Sub2ApiKeyRow>({
    url: '/keys',
    method: 'POST',
    accessToken,
    body: {
      name: CONFIG.sub2apiAppKeyName,
      group_id: targetGid,
    },
  })

  if (!created?.key || !isFullApiKey(created.key)) {
    throw new Sub2HttpError(
      500,
      `创建「${CONFIG.sub2apiAppKeyName}」专用密钥失败，请前往控制台检查账户分组权限`,
    )
  }

  const meta = resolveGroupMeta(
    created.group_id ?? created.group?.id ?? targetGid,
    created.group?.name,
    created.group?.allow_image_generation,
  )

  return {
    keyId: created.id,
    apiKey: created.key,
    keyName: created.name || CONFIG.sub2apiAppKeyName,
    ...meta,
    groups,
  }
}

export async function switchSub2KeyGroup(
  accessToken: string,
  keyId: number,
  groupId: number,
): Promise<{
  keyId: number
  apiKey: string
  groupId: number
  groupName: string
  allowsImage: boolean
  groups: Sub2GroupItem[]
}> {
  const groups = await fetchSub2Groups(accessToken).catch(() => [] as Sub2GroupItem[])
  const updated = await sub2Request<Sub2ApiKeyRow>({
    url: `/keys/${keyId}`,
    method: 'PUT',
    accessToken,
    body: {
      name: CONFIG.sub2apiAppKeyName,
      group_id: groupId,
    },
  })

  const found = groups.find((g) => g.id === groupId)
  return {
    keyId: updated.id || keyId,
    apiKey: updated.key,
    groupId,
    groupName:
      found?.name ||
      updated.group?.name ||
      (groupId === CONFIG.sub2apiDefaultGroupId
        ? CONFIG.sub2apiDefaultGroupName
        : `分组 #${groupId}`),
    allowsImage:
      found !== undefined
        ? found.allowImageGeneration
        : Boolean(updated.group?.allow_image_generation ?? true),
    groups,
  }
}

export async function redeemSub2Code(accessToken: string, code: string) {
  const res = await sub2Request<{
    message: string
    type: string
    value: number
    new_balance?: number
  }>({
    url: '/redeem',
    method: 'POST',
    accessToken,
    body: { code: code.trim() },
  })
  return {
    message: res.message || '兑换成功',
    addedCredits: usdToPoints(Number(res.value) || 0),
    newBalanceCredits:
      res.new_balance !== undefined ? usdToPoints(Number(res.new_balance)) : undefined,
  }
}

export async function fetchSub2UsageSummary(accessToken: string) {
  const stats = await sub2Request<{
    total_requests: number
    total_cost: number
    total_actual_cost: number
  }>({
    url: '/usage/stats?start_date=2000-01-01&end_date=2030-12-31&timezone=Asia%2FShanghai',
    accessToken,
  })
  return {
    usageCount: Number(stats?.total_requests) || 0,
    totalCostCredits: usdToPoints(Number(stats?.total_actual_cost) || 0),
  }
}

function formatTimeLabel(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const now = new Date()
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  const hm = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  if (sameDay) return `今天 ${hm}`
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
}

export async function fetchSub2UsageLogs(
  accessToken: string,
  page = 1,
  pageSize = 30,
): Promise<UsageLogRecord[]> {
  const data = await sub2Request<{
    items?: Array<{
      id: number
      model: string
      actual_cost: number
      image_count: number
      created_at: string
      request_type?: string
    }>
  }>({
    url: `/usage?page=${page}&page_size=${pageSize}`,
    accessToken,
  })

  return (data?.items || []).map((row) => {
    const isImage =
      (row.image_count && row.image_count > 0) ||
      /image/i.test(row.model || '') ||
      /image/i.test(row.request_type || '')
    const costPts = usdToPoints(Number(row.actual_cost) || 0)
    const timeStr = formatTimeLabel(row.created_at)
    const shortModel = (row.model || 'auto').replace(/^gpt-image-?/i, 'Image ')
    return {
      id: `sub2-log-${row.id}`,
      kind: isImage ? 'image' : 'chat',
      title: isImage
        ? `AI 创作${row.image_count > 0 ? ` · ${row.image_count} 张` : ''}`
        : '灵感助手对话',
      meta: `${timeStr} · ${shortModel}`,
      creditsDelta: -Math.abs(costPts),
      createdAt: timeStr,
    }
  })
}

export async function listSub2AvailableModels(apiKey: string): Promise<{
  imageModels: string[]
  chatModels: string[]
}> {
  if (!apiKey) {
    return {
      imageModels: [CONFIG.sub2apiDefaultImageModel, 'gpt-image-2'],
      chatModels: [CONFIG.sub2apiDefaultChatModel],
    }
  }
  try {
    const res = await sub2Request<{ data?: Array<{ id?: string }> }>({
      url: '/v1/models',
      baseUrl: CONFIG.sub2apiBaseUrl,
      apiKey,
      rawResponse: true,
      timeoutMs: 10_000,
    })
    const allIds = (Array.isArray(res?.data) ? res.data : [])
      .map((m) => String(m.id || '').trim())
      .filter(Boolean)

    const imageDynamic = allIds.filter((id) =>
      /^(gpt-image|dall-e|flux|seedream|recraft|ideogram|midjourney)/i.test(id),
    )
    const chatDynamic = allIds.filter(
      (id) =>
        !/image|dall-e|flux|seedream|recraft|ideogram|midjourney|embedding|tts|whisper|audio|realtime|moderation|rerank|babbage|davinci/i.test(
          id,
        ),
    )

    return {
      imageModels:
        imageDynamic.length > 0
          ? Array.from(new Set([CONFIG.sub2apiDefaultImageModel, ...imageDynamic]))
          : [CONFIG.sub2apiDefaultImageModel, 'gpt-image-2'],
      chatModels: Array.from(
        new Set([CONFIG.sub2apiDefaultChatModel, ...chatDynamic]),
      ),
    }
  } catch {
    return {
      imageModels: [CONFIG.sub2apiDefaultImageModel, 'gpt-image-2'],
      chatModels: [CONFIG.sub2apiDefaultChatModel],
    }
  }
}

export async function listSub2ImageModels(apiKey: string): Promise<string[]> {
  const { imageModels } = await listSub2AvailableModels(apiKey)
  return imageModels
}

const SLOW_IMAGE_ORIGIN = 'https://chatgpt2api.343426.xyz'
const FAST_IMAGE_ORIGIN = 'https://chatgpt2api.264341.xyz'

export function accelerateImageUrl(url: string): string {
  if (url.startsWith(SLOW_IMAGE_ORIGIN)) {
    return FAST_IMAGE_ORIGIN + url.slice(SLOW_IMAGE_ORIGIN.length)
  }
  return url
}

export function isGroupMismatchError(raw: string): boolean {
  return (
    /is not supported by any configured account/i.test(raw) ||
    /in this group/i.test(raw) ||
    /not assigned to any group/i.test(raw)
  )
}

export function humanizeGatewayError(raw: string): string {
  const text = String(raw || '')
  if (isGroupMismatchError(text)) {
    return `当前「${CONFIG.sub2apiAppKeyName}」密钥所属线路不支持该生图模型，请前往「设置 → 创作线路」切换支持生图的线路（如「${CONFIG.sub2apiDefaultGroupName}」）`
  }
  if (/insufficient|balance|quota|额度|余额/i.test(text)) {
    return '账户积分不足，请前往「我的 → 充值」兑换积分后再试'
  }
  if (/rate limit|too many requests|429/i.test(text)) {
    return '当前请求较密集，请稍候几秒再试'
  }
  if (/timeout|timed out|abort/i.test(text)) {
    return '上游显影响应超时，请点击重新生成'
  }
  if (/fetch failed|ECONNRESET|network|socket/i.test(text)) {
    return '网络连接轻微波动，请点击重新生成'
  }
  return text || '画面生成中断，请稍后重试'
}

export function ratioToOpenAiSize(ratio: AspectRatioId | string): string {
  const found = ASPECT_RATIOS.find((r) => r.id === ratio)
  return found ? found.sizeValue : 'auto'
}

export interface UpstreamGeneratedImage {
  imageUrl?: string
  b64?: string
}

export async function callSub2ImageGeneration(input: {
  apiKey: string
  prompt: string
  model?: string
  n?: number
  ratio?: AspectRatioId | string
  quality?: string
  refImage?: { buffer: Buffer; mimeType: string }
  refImages?: Array<{ buffer: Buffer; mimeType: string }>
  signal?: AbortSignal
}): Promise<UpstreamGeneratedImage[]> {
  const count = Math.min(4, Math.max(1, Math.round(Number(input.n) || 1)))
  const model = input.model || CONFIG.sub2apiDefaultImageModel
  const size = ratioToOpenAiSize(input.ratio || 'auto')
  const quality =
    input.quality && input.quality !== 'auto' ? input.quality : undefined

  const resolvedRefs =
    input.refImages && input.refImages.length > 0
      ? input.refImages
      : input.refImage
        ? [input.refImage]
        : []

  let res: Response
  if (resolvedRefs.length > 0) {
    const buildForm = () => {
      const form = new FormData()
      for (const [idx, ref] of resolvedRefs.entries()) {
        const ext =
          ref.mimeType === 'image/png'
            ? 'png'
            : ref.mimeType === 'image/webp'
              ? 'webp'
              : 'jpg'
        const blob = new Blob([new Uint8Array(ref.buffer)], {
          type: ref.mimeType,
        })
        form.append(
          'image',
          blob,
          resolvedRefs.length === 1
            ? `reference.${ext}`
            : `reference-${idx + 1}.${ext}`,
        )
      }
      form.append('model', model)
      form.append('prompt', input.prompt)
      form.append('n', String(count))
      form.append('size', size)
      if (quality) form.append('quality', quality)
      return form
    }

    let lastErr: unknown
    res = undefined as unknown as Response
    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        res = await fetch(`${CONFIG.sub2apiBaseUrl}/v1/images/edits`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${input.apiKey}`,
          },
          body: buildForm(),
          signal: input.signal ?? AbortSignal.timeout(180_000),
        })
        break
      } catch (err) {
        lastErr = err
        if (attempt < 2 && isTransientNetworkError(err)) {
          await sleep(400 * (attempt + 1))
          continue
        }
        throw err
      }
    }
    if (!res) throw lastErr
  } else {
    const payload: Record<string, unknown> = {
      model,
      prompt: input.prompt,
      n: count,
      size,
    }
    if (quality) payload.quality = quality

    res = await resilientFetch(
      `${CONFIG.sub2apiBaseUrl}/v1/images/generations`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${input.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: input.signal ?? AbortSignal.timeout(180_000),
      },
      2,
    )
  }

  const rawText = await res.text()
  let parsed: unknown = null
  try {
    parsed = JSON.parse(rawText)
  } catch {
    parsed = null
  }

  if (!res.ok) {
    const errObj = parsed as Sub2Envelope<unknown> | null
    const msg =
      errObj?.message ||
      errObj?.error?.message ||
      rawText.slice(0, 180) ||
      `HTTP ${res.status}`
    throw new Sub2HttpError(res.status, msg)
  }

  let body = parsed
  if (body && typeof body === 'object' && 'code' in body) {
    const env = body as Sub2Envelope<unknown>
    if (env.code !== 0) {
      throw new Sub2HttpError(400, env.message || '生图失败')
    }
    body = env.data
  }

  const dataArr = (
    body as { data?: Array<{ url?: string; b64_json?: string }>; error?: { message?: string } }
  )?.data
  const bodyErr = (body as { error?: { message?: string } })?.error?.message
  if (bodyErr) {
    throw new Sub2HttpError(500, bodyErr)
  }

  const outputs: UpstreamGeneratedImage[] = []
  for (const item of dataArr || []) {
    if (item.url) {
      outputs.push({ imageUrl: accelerateImageUrl(item.url) })
    } else if (item.b64_json) {
      const comma = item.b64_json.indexOf(',')
      const clean =
        item.b64_json.startsWith('data:') && comma >= 0
          ? item.b64_json.slice(comma + 1)
          : item.b64_json
      outputs.push({ b64: clean.replace(/\s/g, '') })
    }
  }

  if (outputs.length === 0) {
    throw new Sub2HttpError(500, '上游未返回有效图片数据')
  }
  return outputs
}

/**
 * Deduplicating stream text accumulator (handles gateway duplicate chunk replays).
 */
export function createStreamTextAccumulator() {
  let full = ''
  let pending = ''

  function flushWith(piece: string): string {
    const combined = pending + piece
    pending = ''
    if (!combined) return full
    if (!full || combined.startsWith(full)) {
      full = combined
      return full
    }
    if (combined.length >= 6) {
      const win = full.slice(-Math.max(combined.length + 400, 800))
      if (win.includes(combined)) return full
    }
    const win = full.slice(-Math.max(combined.length + 400, 800))
    let skip = 0
    for (let w = win.length - 1; w >= 12; w--) {
      let match = 0
      while (
        match < combined.length &&
        w + match < win.length &&
        win[w + match] === combined[match]
      ) {
        match++
      }
      if (match >= 12 && match > skip) skip = match
    }
    if (skip >= 12) {
      const rest = combined.slice(skip)
      if (!rest) return full
      if (rest.length >= 6 && win.includes(rest)) return full
      full += rest
      return full
    }
    full += combined
    return full
  }

  return {
    feed(piece: string): string {
      if (!piece) return full
      pending += piece
      if (full.length >= 12 && pending.length < 12) return full
      return flushWith('')
    },
    end(): string {
      return flushWith('')
    },
  }
}

const ASSISTANT_SYSTEM_INSTRUCTIONS = [
  '你是「光匣」AI 影像创作工作室的摄影指导与提示词专家。',
  '请用简洁、有审美感的中文回答用户的画面构思、调色或修图问题（前言不超过 2 句话）。',
  '当用户需要画面方案、提示词润色、同款分析或风格推荐时，请在回复末尾附上 2 到 3 个可直接用于生图的配方块，严格使用如下标签格式（不要放进代码块）：',
  '<recipe badge="风格标签" title="简短方案标题">完整、具体、可直接生图的中文画面提示词（包含主体、光影、镜头、色调与质感细节）</recipe>',
  '除 <recipe> 标签外，禁止输出任何其他 HTML/JSX/GenUI 标签（不要输出 <box>、<card>、<button>、GenUI.copy 等）。',
].join('\n')

function extractRecipesAndCleanText(rawText: string): {
  visibleText: string
  recipes: PromptRecipe[]
  generatingRecipe: boolean
} {
  const recipes: PromptRecipe[] = []
  const recipeRe =
    /<recipe\b([^>]*)>([\s\S]*?)<\/recipe>/gi

  let idx = 0
  let cleaned = rawText.replace(recipeRe, (_, attrStr: string, inner: string) => {
    const badgeMatch = /badge=["']([^"']+)["']/i.exec(attrStr)
    const titleMatch = /title=["']([^"']+)["']/i.exec(attrStr)
    const prompt = inner.replace(/<[^>]+>/g, '').trim()
    if (prompt.length >= 8) {
      idx += 1
      recipes.push({
        id: `rcp-${idx}-${Buffer.from(prompt.slice(0, 12)).toString('hex').slice(0, 8)}`,
        badge: badgeMatch?.[1]?.trim() || '灵感方案',
        title: titleMatch?.[1]?.trim() || prompt.slice(0, 14),
        prompt,
      })
    }
    return ''
  })

  // Detect & hide any trailing incomplete `<recipe ...` tag while streaming
  let generatingRecipe = false
  const incompleteIdx = cleaned.search(/<recipe\b[^>]*$/i)
  if (incompleteIdx !== -1) {
    generatingRecipe = true
    cleaned = cleaned.slice(0, incompleteIdx)
  } else {
    const openIdx = cleaned.search(/<recipe\b[\s\S]*$/i)
    if (openIdx !== -1) {
      generatingRecipe = true
      cleaned = cleaned.slice(0, openIdx)
    }
  }

  // Strip stray GenUI tags if upstream model injects them
  cleaned = cleaned
    .replace(/<\/?(?:box|row|card|grid|grid-item|button|icon|divider|title|text|Cite|AsyncImage)\b[^>]*>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return { visibleText: cleaned, recipes, generatingRecipe }
}

function deltaFromSseJson(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return ''
  const evt = raw as {
    type?: string
    delta?: string
    message?: string
    error?: { message?: string }
    response?: { error?: { message?: string } }
    choices?: Array<{ delta?: { content?: string } }>
  }
  if (evt.type === 'response.output_text.delta' && typeof evt.delta === 'string') {
    return evt.delta
  }
  if (evt.type === 'error' || evt.type === 'response.failed') {
    throw new Error(
      evt.error?.message ||
        evt.message ||
        evt.response?.error?.message ||
        '对话服务响应异常',
    )
  }
  if (typeof evt.choices?.[0]?.delta?.content === 'string') {
    return evt.choices[0].delta.content
  }
  return ''
}

export async function streamSub2AssistantChat(input: {
  apiKey: string
  model?: string
  history: Array<{
    role: 'user' | 'assistant'
    text: string
    refImages?: string[]
  }>
  onProgress: (state: {
    visibleText: string
    recipes: PromptRecipe[]
    generatingRecipe: boolean
  }) => void
  signal?: AbortSignal
}): Promise<{ visibleText: string; recipes: PromptRecipe[] }> {
  const chosenModel = (input.model || CONFIG.sub2apiDefaultChatModel).trim() || 'auto'
  const preferChatCompletions = /^(claude|gemini|deepseek|qwen|glm|kimi|doubao)/i.test(
    chosenModel,
  )

  const buildChatCompletionsRequest = () => {
    const chatMessages: Array<Record<string, unknown>> = [
      { role: 'system', content: ASSISTANT_SYSTEM_INSTRUCTIONS },
    ]
    for (const msg of input.history) {
      if (msg.role === 'assistant') {
        chatMessages.push({
          role: 'assistant',
          content: msg.text || ' ',
        })
      } else if (msg.refImages && msg.refImages.length > 0) {
        const parts: Array<Record<string, unknown>> = []
        if (msg.text.trim()) {
          parts.push({ type: 'text', text: msg.text.trim() })
        }
        for (const imgUrl of msg.refImages) {
          if (/^(https?:\/\/|data:image\/)/i.test(imgUrl)) {
            parts.push({
              type: 'image_url',
              image_url: { url: imgUrl },
            })
          }
        }
        chatMessages.push({
          role: 'user',
          content:
            parts.length > 0
              ? parts
              : [{ type: 'text', text: '请帮我分析画面并提供出图方案' }],
        })
      } else {
        chatMessages.push({
          role: 'user',
          content: msg.text.trim() || '请帮我分析画面并提供出图方案',
        })
      }
    }

    return resilientFetch(
      `${CONFIG.sub2apiBaseUrl}/v1/chat/completions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${input.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          model: chosenModel,
          messages: chatMessages,
          stream: true,
        }),
        signal: input.signal ?? AbortSignal.timeout(120_000),
      },
      2,
    )
  }

  let res: Response
  if (preferChatCompletions) {
    res = await buildChatCompletionsRequest()
  } else {
    const openResponsesInput = input.history.map((msg) => {
      if (msg.role === 'assistant') {
        return {
          type: 'message',
          role: 'assistant',
          content: [{ type: 'output_text', text: msg.text || ' ' }],
        }
      }
      const content: Array<Record<string, unknown>> = []
      if (msg.text.trim()) {
        content.push({ type: 'input_text', text: msg.text.trim() })
      }
      for (const imgUrl of msg.refImages || []) {
        if (/^(https?:\/\/|data:image\/)/i.test(imgUrl)) {
          content.push({
            type: 'input_image',
            image_url: imgUrl,
            detail: 'auto',
          })
        }
      }
      if (content.length === 0) {
        content.push({ type: 'input_text', text: '请帮我分析画面并提供出图方案' })
      }
      return {
        type: 'message',
        role: 'user',
        content,
      }
    })

    res = await resilientFetch(
      `${CONFIG.sub2apiBaseUrl}/v1/responses`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${input.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          model: chosenModel,
          instructions: ASSISTANT_SYSTEM_INSTRUCTIONS,
          input: openResponsesInput,
          stream: true,
          store: false,
        }),
        signal: input.signal ?? AbortSignal.timeout(120_000),
      },
      2,
    )

    // Automatic fallback to /v1/chat/completions if current group/model does not implement /v1/responses
    if (!res.ok && (res.status === 404 || res.status === 400 || res.status === 422 || res.status === 501)) {
      const fallbackRes = await buildChatCompletionsRequest().catch(() => null)
      if (fallbackRes && fallbackRes.ok) {
        res = fallbackRes
      }
    }
  }

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => '')
    throw new Sub2HttpError(
      res.status,
      humanizeGatewayError(errText.slice(0, 200) || `HTTP ${res.status}`),
    )
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  const acc = createStreamTextAccumulator()
  let sseBuffer = ''
  let fullRaw = ''
  let lastSig = ''

  const handleLine = (line: string) => {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) return
    const payload = trimmed.slice(5).trim()
    if (!payload || payload === '[DONE]') return
    let parsed: unknown = null
    try {
      parsed = JSON.parse(payload)
    } catch {
      return
    }
    const piece = deltaFromSseJson(parsed)
    if (!piece) return
    fullRaw = acc.feed(piece)
    const state = extractRecipesAndCleanText(fullRaw)
    const sig = `${state.visibleText}|${state.recipes.length}|${state.generatingRecipe}`
    if (sig !== lastSig) {
      lastSig = sig
      input.onProgress(state)
    }
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    sseBuffer += decoder.decode(value, { stream: true })
    const lines = sseBuffer.split('\n')
    sseBuffer = lines.pop() || ''
    for (const line of lines) {
      handleLine(line)
    }
  }
  if (sseBuffer.trim()) {
    handleLine(sseBuffer)
  }

  fullRaw = acc.end()
  const extracted = extractRecipesAndCleanText(fullRaw)

  return {
    visibleText:
      extracted.visibleText ||
      (extracted.recipes.length > 0
        ? `为你打磨了 ${extracted.recipes.length} 套可直接出图的画面方案：`
        : '已为你整理画面建议。'),
    recipes: extracted.recipes,
  }
}

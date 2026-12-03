import type {
  AccountSummary,
  AspectRatioId,
  ChatMessageItem,
  ChatSessionItem,
  GeneratedOutput,
  ImageQualityId,
  InspirationItem,
  PromptRecipe,
  SessionKind,
  Sub2GroupItem,
  TemplateCategoryId,
  UsageLogRecord,
  UserPreferences,
  UserProfile,
  WorkItem,
} from '@guangxia/shared'

const TOKEN_STORAGE_KEY = 'guangxia-session-token'

export function getStoredToken(): string {
  if (typeof window === 'undefined') return ''
  return window.localStorage.getItem(TOKEN_STORAGE_KEY) || ''
}

export function setStoredToken(token: string) {
  if (typeof window === 'undefined') return
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token)
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY)
  }
}

export class ApiError extends Error {
  status: number
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers || {})
  const token = getStoredToken()
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  if (
    init.body &&
    !(init.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  })

  const text = await res.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
  }

  if (!res.ok) {
    const errObj = data as { error?: string; code?: string } | null
    throw new ApiError(
      res.status,
      errObj?.error || `请求失败 (HTTP ${res.status})`,
      errObj?.code,
    )
  }

  return data as T
}

export function buildFileDownloadUrl(imageUrl: string, filename: string): string {
  const params = new URLSearchParams({
    url: imageUrl,
    filename,
  })
  return `/api/files/download?${params.toString()}`
}

// Auth
export function fetchPublicSettingsApi() {
  return apiFetch<{
    registrationEnabled: boolean
    emailVerifyEnabled: boolean
    promoCodeEnabled: boolean
    siteName: string
  }>('/api/auth/public-settings')
}

export function sendVerifyCodeApi(email: string) {
  return apiFetch<{ ok: boolean; countdown: number }>(
    '/api/auth/send-verify-code',
    {
      method: 'POST',
      body: JSON.stringify({ email }),
    },
  )
}

export function loginApi(email: string, password: string) {
  return apiFetch<{
    token: string
    user: UserProfile
    account: AccountSummary
    groups: Sub2GroupItem[]
    availableImageModels?: string[]
    availableChatModels?: string[]
  }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export function registerApi(
  email: string,
  password: string,
  verifyCode: string,
) {
  return apiFetch<{
    token: string
    user: UserProfile
    account: AccountSummary
    groups: Sub2GroupItem[]
  }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, verifyCode }),
  })
}

export function fetchAuthSessionApi() {
  return apiFetch<{
    loggedIn: boolean
    user?: UserProfile
    account?: AccountSummary
    groups?: Sub2GroupItem[]
    availableImageModels?: string[]
    availableChatModels?: string[]
  }>('/api/auth/session')
}

export function logoutApi() {
  return apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' })
}

// Account, Profile & Config
export function fetchAccountSummaryApi() {
  return apiFetch<AccountSummary>('/api/account/summary')
}

export function fetchAccountLogsApi(page = 1, pageSize = 30) {
  return apiFetch<{ items: UsageLogRecord[] }>(
    `/api/account/logs?page=${page}&pageSize=${pageSize}`,
  )
}

export function redeemCodeApi(code: string) {
  return apiFetch<{
    ok: boolean
    message: string
    addedCredits: number
    account?: AccountSummary | null
  }>('/api/account/redeem', {
    method: 'POST',
    body: JSON.stringify({ code }),
  })
}

export function patchProfileApi(patch: {
  nickname?: string
  bio?: string
  avatarUrl?: string
  styleTags?: string[]
  preferences?: Partial<UserPreferences>
}) {
  return apiFetch<{ user: UserProfile }>('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
}

export function uploadAvatarFileApi(file: File) {
  const form = new FormData()
  form.append('file', file)
  return apiFetch<{ avatarUrl: string; user: UserProfile }>(
    '/api/profile/avatar',
    {
      method: 'POST',
      body: form,
    },
  )
}

export function switchGroupApi(groupId: number) {
  return apiFetch<{
    user: UserProfile
    groups: Sub2GroupItem[]
    availableImageModels: string[]
    availableChatModels?: string[]
  }>('/api/config/group', {
    method: 'PUT',
    body: JSON.stringify({ groupId }),
  })
}

export function syncDedicatedKeyApi() {
  return apiFetch<{
    user: UserProfile
    groups: Sub2GroupItem[]
    availableImageModels: string[]
    availableChatModels?: string[]
  }>('/api/config/sync-key', {
    method: 'POST',
  })
}

// Media Uploads
export function uploadReferenceFileApi(file: File) {
  const form = new FormData()
  form.append('file', file)
  return apiFetch<{
    url: string
    thumbUrl: string
    aspectRatio: number
  }>('/api/uploads/reference', {
    method: 'POST',
    body: form,
  })
}

// Sessions
export function fetchSessionsApi() {
  return apiFetch<{ sessions: ChatSessionItem[] }>('/api/sessions')
}

export function createSessionApi(kind: SessionKind, title?: string) {
  return apiFetch<{ session: ChatSessionItem }>('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ kind, title }),
  })
}

export function deleteSessionApi(sessionId: string) {
  return apiFetch<{ ok: boolean }>(`/api/sessions/${sessionId}`, {
    method: 'DELETE',
  })
}

export function restoreSessionApi(sessionId: string) {
  return apiFetch<{ ok: boolean }>(`/api/sessions/${sessionId}/restore`, {
    method: 'POST',
  })
}

// Async Image Generation
export function createImageTaskApi(payload: {
  sessionId?: string
  prompt: string
  displayText: string
  refImages: string[]
  model: string
  ratio: AspectRatioId
  count: number
  quality: ImageQualityId
  recipeSourceId?: string
}) {
  return apiFetch<{
    taskId: string
    sessionId: string
    sessionTitle: string
    userMessage: ChatMessageItem
    assistantMessage: ChatMessageItem
  }>('/api/images/tasks', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function pollImageTaskApi(taskId: string) {
  return apiFetch<{
    taskId: string
    sessionId: string
    messageId: string
    status: 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled'
    progress: number
    errorMessage?: string
    outputs: GeneratedOutput[]
    works: WorkItem[]
  }>(`/api/images/tasks/${taskId}`)
}

export function cancelImageTaskApi(taskId: string) {
  return apiFetch<{ ok: boolean }>(`/api/images/tasks/${taskId}/cancel`, {
    method: 'POST',
  })
}

export function retryImageOutputApi(payload: {
  sessionId: string
  messageId: string
  outputId: string
  prompt?: string
  model?: string
  ratio?: AspectRatioId
  quality?: ImageQualityId
  refImages?: string[]
  currentOutputs?: GeneratedOutput[]
}) {
  return apiFetch<{
    taskId: string
    outputs: GeneratedOutput[]
  }>('/api/images/retry', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

// Assistant SSE Streaming
export async function streamAssistantChatApi(
  payload: {
    sessionId?: string
    text: string
    refImages?: string[]
    history?: Array<{
      role: 'user' | 'assistant'
      text: string
    }>
    model?: string
  },
  handlers: {
    onMeta: (meta: {
      sessionId: string
      sessionTitle: string
      userMessage: ChatMessageItem
      assistantMessage: ChatMessageItem
    }) => void
    onDelta: (delta: {
      messageId: string
      text: string
      recipes?: PromptRecipe[]
      generatingRecipe?: boolean
    }) => void
    onDone: (done: { sessionId: string; message: ChatMessageItem }) => void
    onError: (err: { messageId?: string; error: string }) => void
  },
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  }
  const token = getStoredToken()
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify(payload),
  })

  if (!res.ok || !res.body) {
    const errBody = await res.json().catch(() => null)
    throw new ApiError(
      res.status,
      (errBody as { error?: string } | null)?.error || `请求失败 (${res.status})`,
    )
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const processBlock = (block: string) => {
    const lines = block.split('\n')
    let eventName = 'message'
    let dataStr = ''
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim()
      } else if (line.startsWith('data:')) {
        dataStr += line.slice(5).trim()
      }
    }
    if (!dataStr) return
    try {
      const parsed = JSON.parse(dataStr)
      if (eventName === 'meta') handlers.onMeta(parsed)
      else if (eventName === 'delta') handlers.onDelta(parsed)
      else if (eventName === 'done') handlers.onDone(parsed)
      else if (eventName === 'error') handlers.onError(parsed)
    } catch {
      // Ignore malformed partial block
    }
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n\n')
    buffer = parts.pop() || ''
    for (const part of parts) {
      if (part.trim()) processBlock(part)
    }
  }
  if (buffer.trim()) {
    processBlock(buffer)
  }
}

// Inspiration, Works & Community
export function fetchInspirationFeedApi(params: {
  category?: TemplateCategoryId
  q?: string
  tag?: string
  page?: number
  pageSize?: number
}) {
  const qs = new URLSearchParams()
  if (params.category) qs.set('category', params.category)
  if (params.q) qs.set('q', params.q)
  if (params.tag) qs.set('tag', params.tag)
  if (params.page) qs.set('page', String(params.page))
  if (params.pageSize) qs.set('pageSize', String(params.pageSize))
  return apiFetch<{
    items: InspirationItem[]
    page: number
    hasMore: boolean
  }>(`/api/inspiration?${qs.toString()}`)
}

export function fetchInspirationDetailApi(id: string) {
  return apiFetch<{ item: InspirationItem }>(
    `/api/inspiration/${encodeURIComponent(id)}`,
  )
}

export function toggleLikeApi(id: string) {
  return apiFetch<{ liked: boolean; favorited: boolean; likesCount: number }>(
    `/api/inspiration/${encodeURIComponent(id)}/like`,
    { method: 'POST' },
  )
}

export function toggleFavoriteApi(id: string) {
  return apiFetch<{ liked: boolean; favorited: boolean; likesCount: number }>(
    `/api/inspiration/${encodeURIComponent(id)}/favorite`,
    { method: 'POST' },
  )
}

export function fetchFavoritesApi() {
  return apiFetch<{ items: InspirationItem[] }>('/api/favorites')
}

export function fetchWorksApi() {
  return apiFetch<{ works: WorkItem[] }>('/api/works')
}

export function fetchWorkByIdApi(workId: string) {
  return apiFetch<{ work: WorkItem; savedInPortfolio: boolean }>(
    `/api/works/${encodeURIComponent(workId)}`,
  )
}

export function saveWorkApi(work: Partial<WorkItem> & { imageUrl: string }) {
  return apiFetch<{ work: WorkItem }>('/api/works', {
    method: 'POST',
    body: JSON.stringify(work),
  })
}

export function deleteWorkApi(workId: string) {
  return apiFetch<{ ok: boolean }>(`/api/works/${encodeURIComponent(workId)}`, {
    method: 'DELETE',
  })
}

export function restoreWorkApi(workId: string) {
  return apiFetch<{ ok: boolean }>(
    `/api/works/${encodeURIComponent(workId)}/restore`,
    { method: 'POST' },
  )
}

export function fetchMyCommunityPostsApi() {
  return apiFetch<{
    items: InspirationItem[]
    publishedByWorkId: Record<string, string>
  }>('/api/community/mine')
}

export function publishCommunityPostApi(form: FormData) {
  return apiFetch<{ post: InspirationItem; workId: string }>(
    '/api/community/posts',
    {
      method: 'POST',
      body: form,
    },
  )
}

export function unpublishCommunityPostApi(postId: string) {
  return apiFetch<{ ok: boolean; workId: string | null }>(
    `/api/community/posts/${encodeURIComponent(postId)}`,
    { method: 'DELETE' },
  )
}

export function restoreCommunityPostApi(postId: string) {
  return apiFetch<{ ok: boolean }>(
    `/api/community/posts/${encodeURIComponent(postId)}/restore`,
    { method: 'POST' },
  )
}

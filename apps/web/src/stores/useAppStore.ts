import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type {
  AccountSummary,
  ActiveRecipe,
  AspectRatioId,
  ChatMessageItem,
  ChatSessionItem,
  ImageQualityId,
  InspirationItem,
  SessionKind,
  Sub2GroupItem,
  TemplateCategoryId,
  UsageLogRecord,
  UserProfile,
  WorkItem,
} from '@guangxia/shared'
import {
  getCachedImageRatio,
  inferAspectRatioId,
} from '../lib/imageRatioCache'
import {
  clearAllLocalCache,
  compressAndSaveFileToIndexedDb,
  getLocalCacheStats,
  loadLocalSessions,
  loadLocalWorks,
  removeLocalSession,
  removeLocalWork,
  resolveUrlToBlob,
  resolveUrlToDataUrl,
  saveDataUrlToIndexedDb,
  saveLocalSession,
  saveLocalWork,
} from '../lib/localMediaDb'
import {
  cancelImageTaskApi,
  createImageTaskApi,
  fetchAccountLogsApi,
  fetchAccountSummaryApi,
  fetchAuthSessionApi,
  fetchFavoritesApi,
  fetchInspirationDetailApi,
  fetchInspirationFeedApi,
  fetchMyCommunityPostsApi,
  loginApi,
  logoutApi,
  patchProfileApi,
  pollImageTaskApi,
  publishCommunityPostApi,
  redeemCodeApi,
  registerApi,
  restoreCommunityPostApi,
  retryImageOutputApi,
  sendVerifyCodeApi,
  setStoredToken,
  streamAssistantChatApi,
  switchGroupApi,
  syncDedicatedKeyApi,
  toggleFavoriteApi,
  toggleLikeApi,
  unpublishCommunityPostApi,
  uploadAvatarFileApi,
} from '../lib/api'

const guestUser: UserProfile = {
  id: 'guest',
  sub2apiUserId: 0,
  email: '未登录',
  nickname: '未登录访客',
  avatarUrl: '/icon.svg',
  bio: '登录后同步云端作品、会话与创作积分',
  styleTags: ['人像写真', '复古胶片'],
  role: 'user',
  preferences: {
    defaultImageModel: 'gpt-image-2.5',
    defaultChatModel: 'auto',
    defaultRatio: '3:4',
    defaultQuality: 'high',
    defaultCount: 1,
    autoSaveWorks: true,
    watermarkFreeDownload: true,
  },
  boundKeyName: '光匣',
  boundKeyMasked: '登录后自动绑定',
  boundGroupId: 12,
  boundGroupName: '限时特价',
  boundGroupAllowsImage: true,
}

const guestAccount: AccountSummary = {
  creditsBalance: 0,
  usageCount: 0,
  totalCostCredits: 0,
  groupId: 12,
  groupName: '限时特价',
  allowsImage: true,
}

function makeLocalEmptySession(kind: SessionKind = 'image'): ChatSessionItem {
  return {
    id: `local-${kind}-${Date.now()}`,
    kind,
    title: kind === 'image' ? '新创作' : '新助手',
    messageCount: 0,
    updatedAt: '刚刚',
    messages: [],
  }
}

export interface ToastState {
  id: number
  text: string
  tone?: 'default' | 'success' | 'danger'
  undoLabel?: string
  onUndo?: () => void
}

interface PendingTaskMeta {
  taskId: string
  sessionId: string
  messageId: string
  singleRefOriginal?: string
}

const activePollTimers = new Map<string, number>()
let latestInspirationReqId = 0
let activeInspirationFilter: { category: TemplateCategoryId; q: string } = {
  category: 'all',
  q: '',
}

interface AppState {
  bootstrapped: boolean
  loggedIn: boolean
  authRedirectCounter: number
  user: UserProfile
  account: AccountSummary
  groups: Sub2GroupItem[]
  logs: UsageLogRecord[]
  availableImageModels: string[]
  availableChatModels: string[]

  sessions: ChatSessionItem[]
  activeSessionId: string
  draft: string
  imageDraft: string
  assistantDraft: string
  refImages: string[]
  uploadingRef: boolean
  activeRecipe: ActiveRecipe | null
  imageModel: string
  chatModel: string
  ratio: AspectRatioId
  count: number
  quality: ImageQualityId
  pendingTasks: PendingTaskMeta[]
  assistantStreaming: boolean
  generatingRecipeMessageId: string | null
  photoPickerTrigger: number
  recentTemplateRefs: Array<{ id: string; url: string; label: string }>

  inspirationItems: InspirationItem[]
  inspirationLoading: boolean
  inspirationHasMore: boolean
  favoritedItemsList: InspirationItem[]
  myPublishedPosts: InspirationItem[]
  works: WorkItem[]
  ephemeralWorks: WorkItem[]
  localCacheSizeLabel: string
  publishingWork: boolean

  drawerOpen: boolean
  pwaSheetOpen: boolean
  publishWorkTarget: WorkItem | null
  toast: ToastState | null

  bootstrapApp: () => Promise<void>
  hydrateAuthenticatedData: () => Promise<void>
  resumePendingTasks: () => void
  requireLogin: (reason?: string) => boolean

  showToast: (
    text: string,
    tone?: ToastState['tone'],
    undo?: { label: string; action: () => void },
  ) => void
  dismissToast: () => void
  setDrawerOpen: (open: boolean) => void
  setPwaSheetOpen: (open: boolean) => void
  openPublishSheet: (work: WorkItem | null) => void

  sendVerifyCode: (
    email: string,
  ) => Promise<{ ok: boolean; countdown?: number; error?: string }>
  login: (
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; error?: string }>
  register: (
    email: string,
    password: string,
    verifyCode: string,
  ) => Promise<{ ok: boolean; error?: string }>
  logout: () => Promise<void>

  updateProfile: (
    patch: Partial<
      Pick<UserProfile, 'nickname' | 'bio' | 'avatarUrl' | 'styleTags'>
    >,
  ) => Promise<void>
  uploadAvatar: (file: File) => Promise<string | null>
  updatePreferences: (
    patch: Partial<UserProfile['preferences']>,
  ) => Promise<void>
  switchGroup: (groupId: number) => Promise<void>
  syncDedicatedKey: () => Promise<void>
  redeemCode: (code: string) => Promise<{ ok: boolean; message: string }>
  refreshAccountAndLogs: () => Promise<void>

  setDraft: (val: string) => void
  addRefImage: (url: string) => void
  uploadRefFiles: (files: FileList | File[]) => Promise<void>
  removeRefImage: (idx: number) => void
  moveRefImage: (fromIdx: number, toIdx: number) => void
  clearRefImages: () => void
  setActiveRecipe: (recipe: ActiveRecipe | null) => void
  expandActiveRecipeToDraft: () => void
  setImageParams: (
    patch: Partial<{
      imageModel: string
      chatModel: string
      ratio: AspectRatioId
      count: number
      quality: ImageQualityId
    }>,
  ) => void

  switchMode: (kind: SessionKind) => void
  createSession: (kind: SessionKind) => string
  selectSession: (id: string) => void
  deleteSession: (id: string) => void
  sendPrompt: () => Promise<void>
  cancelGenerationTask: (messageId: string) => Promise<void>
  triggerPhotoPicker: () => void
  retryOutput: (
    sessionId: string,
    messageId: string,
    outputId: string,
  ) => Promise<void>
  applyRecipeToImage: (prompt: string, refImages?: string[]) => void
  useTemplateForCreation: (item: InspirationItem) => void

  loadInspirationFeed: (params?: {
    category?: TemplateCategoryId
    q?: string
    page?: number
    append?: boolean
  }) => Promise<void>
  ensureInspirationDetail: (id: string) => Promise<InspirationItem | null>

  findWorkOrOutput: (
    id: string | undefined,
  ) => { work: WorkItem; savedInPortfolio: boolean } | null
  saveWorkManually: (work: WorkItem) => Promise<void>
  toggleLikeItem: (id: string) => Promise<void>
  toggleFavoriteItem: (id: string) => Promise<void>
  deleteWork: (workId: string) => Promise<void>
  publishWorkToCommunity: (input: {
    work: WorkItem
    title: string
    description: string
    category: Exclude<TemplateCategoryId, 'all' | 'community'>
    tags: string[]
    showPrompt: boolean
  }) => Promise<void>
  unpublishCommunityPost: (postId: string) => Promise<void>
  refreshLocalCacheStats: () => Promise<void>
  clearLocalMediaCache: () => Promise<void>
}

const initialSession = makeLocalEmptySession('image')

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => {
      const currentUserKey = () => {
        const st = get()
        return st.loggedIn && st.user.id && st.user.id !== 'guest'
          ? st.user.id
          : 'guest'
      }

      const startPollingTask = (meta: PendingTaskMeta) => {
        if (activePollTimers.has(meta.taskId)) return

        const tick = async () => {
          try {
            const res = await pollImageTaskApi(meta.taskId)

            if (res.status === 'queued' || res.status === 'running') {
              set((s) => ({
                sessions: s.sessions.map((sess) =>
                  sess.id === res.sessionId
                    ? {
                        ...sess,
                        messages: sess.messages.map((m) => {
                          if (m.id !== res.messageId) return m
                          const existingById = new Map(
                            (m.outputs || []).map((o) => [o.id, o]),
                          )
                          const mergedOutputs = res.outputs.map((ro) => {
                            const prev = existingById.get(ro.id)
                            // Preserve existing local blob:// URLs for non-retrying sibling outputs
                            if (ro.status !== 'generating' && prev?.imageUrl) {
                              return prev
                            }
                            return ro
                          })
                          return { ...m, outputs: mergedOutputs }
                        }),
                      }
                    : sess,
                ),
              }))
            }

            if (
              res.status === 'succeeded' ||
              res.status === 'failed' ||
              res.status === 'canceled'
            ) {
              activePollTimers.delete(meta.taskId)
              const uKey = currentUserKey()

              // Convert any in-memory data:image/... outputs into IndexedDB binary Blobs
              const hydratedOutputs = await Promise.all(
                res.outputs.map(async (o) => {
                  if (o.imageUrl && o.imageUrl.startsWith('data:image/')) {
                    const saved = await saveDataUrlToIndexedDb(o.imageUrl)
                    return {
                      ...o,
                      imageUrl: saved.objectUrl,
                      originalUrl: o.originalUrl || meta.singleRefOriginal,
                    }
                  }
                  return o
                }),
              )

              const prevSession = get().sessions.find(
                (sess) => sess.id === res.sessionId,
              )
              const prevMsg = prevSession?.messages.find(
                (m) => m.id === res.messageId,
              )
              const prevOutById = new Map(
                (prevMsg?.outputs || []).map((o) => [o.id, o]),
              )

              const finalOutputs = hydratedOutputs.map((ho) => {
                const prev = prevOutById.get(ho.id)
                if (!ho.imageUrl && prev?.imageUrl) {
                  return prev
                }
                return ho
              })

              const newWorkItems: WorkItem[] =
                res.status === 'succeeded'
                  ? hydratedOutputs
                      .filter(
                        (o) =>
                          o.status === 'ready' &&
                          o.imageUrl &&
                          prevOutById.get(o.id)?.imageUrl !== o.imageUrl,
                      )
                      .map((o) => ({
                        id: o.workId || o.id,
                        imageUrl: o.imageUrl!,
                        thumbUrl: o.imageUrl!,
                        originalUrl: o.originalUrl,
                        prompt: o.prompt || '',
                        model: o.model || 'gpt-image-2.5',
                        size: o.size || '3:4',
                        aspectRatio: 0.75,
                        publishedPostId: null,
                        createdAt: '刚刚',
                      }))
                  : []

              const autoSave = get().user.preferences.autoSaveWorks
              if (autoSave && newWorkItems.length > 0) {
                await Promise.all(
                  newWorkItems.map((w) => saveLocalWork(uKey, w)),
                )
              }

              let updatedSessionToPersist: ChatSessionItem | null = null

              set((s) => {
                const nextSessions = s.sessions.map((sess) => {
                  if (sess.id !== res.sessionId) return sess
                  const updated: ChatSessionItem = {
                    ...sess,
                    coverUrl:
                      finalOutputs.find((o) => o.imageUrl)?.imageUrl ||
                      sess.coverUrl,
                    messages: sess.messages.map((m) =>
                      m.id === res.messageId
                        ? { ...m, outputs: finalOutputs }
                        : m,
                    ),
                  }
                  updatedSessionToPersist = updated
                  return updated
                })

                return {
                  sessions: nextSessions,
                  pendingTasks: s.pendingTasks.filter(
                    (t) => t.taskId !== meta.taskId,
                  ),
                  works:
                    autoSave && newWorkItems.length > 0
                      ? [
                          ...newWorkItems.filter(
                            (nw) => !s.works.some((ew) => ew.id === nw.id),
                          ),
                          ...s.works,
                        ]
                      : s.works,
                  ephemeralWorks:
                    !autoSave && newWorkItems.length > 0
                      ? [...newWorkItems, ...s.ephemeralWorks].slice(0, 30)
                      : s.ephemeralWorks,
                }
              })

              if (updatedSessionToPersist) {
                await saveLocalSession(uKey, updatedSessionToPersist)
              }
              void get().refreshLocalCacheStats()

              if (res.status === 'succeeded') {
                void get().refreshAccountAndLogs()
              } else if (res.errorMessage) {
                get().showToast(res.errorMessage, 'danger')
              }
              return
            }
          } catch (err) {
            if ((err as { status?: number })?.status === 404) {
              activePollTimers.delete(meta.taskId)
              set((s) => ({
                pendingTasks: s.pendingTasks.filter(
                  (t) => t.taskId !== meta.taskId,
                ),
              }))
              return
            }
            // Keep polling across transient mobile network blips
          }

          const timer = window.setTimeout(tick, 1600)
          activePollTimers.set(meta.taskId, timer)
        }

        const timer = window.setTimeout(tick, 1200)
        activePollTimers.set(meta.taskId, timer)
      }

      return {
        bootstrapped: false,
        loggedIn: false,
        authRedirectCounter: 0,
        user: guestUser,
        account: guestAccount,
        groups: [
          {
            id: 12,
            name: '限时特价',
            platform: '标准生图与对话',
            rateMultiplier: 1.0,
            allowImageGeneration: true,
          },
        ],
        logs: [],
        availableImageModels: ['gpt-image-2.5', 'gpt-image-2', 'gpt-image-1'],
        availableChatModels: ['auto'],

        sessions: [initialSession],
        activeSessionId: initialSession.id,
        draft: '',
        imageDraft: '',
        assistantDraft: '',
        refImages: [],
        uploadingRef: false,
        activeRecipe: null,
        imageModel: 'gpt-image-2.5',
        chatModel: 'auto',
        ratio: '3:4',
        count: 1,
        quality: 'high',
        pendingTasks: [],
        assistantStreaming: false,
        generatingRecipeMessageId: null,
        photoPickerTrigger: 0,
        recentTemplateRefs: [],

        inspirationItems: [],
        inspirationLoading: true,
        inspirationHasMore: true,
        favoritedItemsList: [],
        myPublishedPosts: [],
        works: [],
        ephemeralWorks: [],
        localCacheSizeLabel: '0 KB',
        publishingWork: false,

        drawerOpen: false,
        pwaSheetOpen: false,
        publishWorkTarget: null,
        toast: null,

        bootstrapApp: async () => {
          // 1. Preload default inspiration feed unless InspirationPage is mounting its own filter
          if (!window.location.pathname.startsWith('/inspiration')) {
            void get().loadInspirationFeed({ category: 'all', page: 1 })
          }

          // 2. Check active BFF auth session
          try {
            const sess = await fetchAuthSessionApi()
            if (sess.loggedIn && sess.user) {
              const prefs = sess.user.preferences
              set({
                bootstrapped: true,
                loggedIn: true,
                user: sess.user,
                account: sess.account || guestAccount,
                groups:
                  sess.groups && sess.groups.length > 0
                    ? sess.groups
                    : get().groups,
                availableImageModels:
                  sess.availableImageModels &&
                  sess.availableImageModels.length > 0
                    ? sess.availableImageModels
                    : get().availableImageModels,
                availableChatModels:
                  sess.availableChatModels &&
                  sess.availableChatModels.length > 0
                    ? sess.availableChatModels
                    : get().availableChatModels,
                imageModel: prefs.defaultImageModel || get().imageModel,
                chatModel: prefs.defaultChatModel || get().chatModel,
                ratio: prefs.defaultRatio || get().ratio,
                quality: prefs.defaultQuality || get().quality,
                count: prefs.defaultCount || get().count,
              })
              await get().hydrateAuthenticatedData()
              get().resumePendingTasks()
            } else {
              setStoredToken('')
              set({
                bootstrapped: true,
                loggedIn: false,
                user: guestUser,
                account: guestAccount,
                works: [],
                myPublishedPosts: [],
                logs: [],
                favoritedItemsList: [],
              })
              void get().refreshLocalCacheStats()
            }
          } catch {
            set({ bootstrapped: true })
            void get().refreshLocalCacheStats()
          }
        },

        hydrateAuthenticatedData: async () => {
          const uKey = currentUserKey()
          const [localSessions, localWorks, myCommRes, favRes] =
            await Promise.all([
              loadLocalSessions(uKey),
              loadLocalWorks(uKey),
              fetchMyCommunityPostsApi().catch(() => ({
                items: [] as InspirationItem[],
                publishedByWorkId: {} as Record<string, string>,
              })),
              fetchFavoritesApi().catch(() => ({ items: [] })),
            ])

          const publishedMap = myCommRes.publishedByWorkId || {}
          const syncedWorks = localWorks.map((w) => {
            const postId = publishedMap[w.id] ?? null
            if ((w.publishedPostId || null) !== postId) {
              const nextWork = { ...w, publishedPostId: postId }
              void saveLocalWork(uKey, nextWork)
              return nextWork
            }
            return w
          })

          set((s) => {
            const currentActive = s.sessions.find(
              (it) => it.id === s.activeSessionId,
            )
            const hasActiveMessages = Boolean(
              currentActive && currentActive.messages.length > 0,
            )
            const storedIds = new Set(localSessions.map((r) => r.id))
            const unsavedInMemory = s.sessions.filter(
              (it) => it.messages.length > 0 && !storedIds.has(it.id),
            )
            const emptyHead = makeLocalEmptySession('image')
            const loadedSessions = [
              emptyHead,
              ...unsavedInMemory,
              ...localSessions,
            ]
            return {
              sessions: loadedSessions,
              activeSessionId: hasActiveMessages
                ? s.activeSessionId
                : emptyHead.id,
              works: syncedWorks,
              myPublishedPosts: myCommRes.items,
              favoritedItemsList: favRes.items,
            }
          })

          void get().refreshLocalCacheStats()

          // Fetch remote billing logs & inspiration refresh non-blockingly
          void Promise.all([
            fetchAccountLogsApi(1, 30).catch(() => null),
            fetchInspirationFeedApi({
              category: activeInspirationFilter.category,
              q: activeInspirationFilter.q,
              page: 1,
              pageSize: 48,
            }).catch(() => null),
          ]).then(([logsRes, feedRes]) => {
            set((s) => ({
              logs: logsRes?.items || s.logs,
              inspirationItems: feedRes?.items?.length
                ? feedRes.items
                : s.inspirationItems,
            }))
          })
        },

        resumePendingTasks: () => {
          for (const task of get().pendingTasks) {
            startPollingTask(task)
          }
        },

        requireLogin: (reason = '请先登录光匣账号') => {
          if (get().loggedIn) return true
          get().showToast(reason, 'default')
          set((s) => ({ authRedirectCounter: s.authRedirectCounter + 1 }))
          return false
        },

        showToast: (text, tone = 'default', undo) => {
          const id = Date.now()
          set({
            toast: {
              id,
              text,
              tone,
              undoLabel: undo?.label,
              onUndo: undo?.action,
            },
          })
          window.setTimeout(
            () => {
              set((s) => (s.toast?.id === id ? { toast: null } : s))
            },
            undo ? 4200 : 2500,
          )
        },

        dismissToast: () => set({ toast: null }),
        setDrawerOpen: (open) => set({ drawerOpen: open }),
        setPwaSheetOpen: (open) => set({ pwaSheetOpen: open }),
        openPublishSheet: (work) => set({ publishWorkTarget: work }),

        sendVerifyCode: async (email) => {
          try {
            const res = await sendVerifyCodeApi(email)
            return { ok: true, countdown: res.countdown || 60 }
          } catch (err) {
            return {
              ok: false,
              error: (err as Error).message || '验证码发送失败',
            }
          }
        },

        login: async (email, password) => {
          try {
            const res = await loginApi(email, password)
            setStoredToken(res.token)
            set({
              loggedIn: true,
              user: res.user,
              account: res.account,
              groups: res.groups.length > 0 ? res.groups : get().groups,
              availableImageModels:
                res.availableImageModels && res.availableImageModels.length > 0
                  ? res.availableImageModels
                  : get().availableImageModels,
              availableChatModels:
                res.availableChatModels && res.availableChatModels.length > 0
                  ? res.availableChatModels
                  : get().availableChatModels,
              chatModel: res.user.preferences.defaultChatModel || get().chatModel,
            })
            await get().hydrateAuthenticatedData()
            return { ok: true }
          } catch (err) {
            return { ok: false, error: (err as Error).message || '登录失败' }
          }
        },

        register: async (email, password, verifyCode) => {
          try {
            const res = await registerApi(email, password, verifyCode)
            setStoredToken(res.token)
            set({
              loggedIn: true,
              user: res.user,
              account: res.account,
              groups: res.groups.length > 0 ? res.groups : get().groups,
            })
            await get().hydrateAuthenticatedData()
            return { ok: true }
          } catch (err) {
            return { ok: false, error: (err as Error).message || '注册失败' }
          }
        },

        logout: async () => {
          await logoutApi().catch(() => {})
          setStoredToken('')
          const fresh = makeLocalEmptySession('image')
          set({
            loggedIn: false,
            user: guestUser,
            account: guestAccount,
            sessions: [fresh],
            activeSessionId: fresh.id,
            works: [],
            myPublishedPosts: [],
            logs: [],
            favoritedItemsList: [],
            pendingTasks: [],
          })
        },

        updateProfile: async (patch) => {
          if (!get().requireLogin()) return
          set((s) => ({ user: { ...s.user, ...patch } }))
          try {
            const res = await patchProfileApi(patch)
            set({ user: res.user })
          } catch (err) {
            get().showToast((err as Error).message || '保存资料失败', 'danger')
          }
        },

        uploadAvatar: async (file) => {
          if (!get().requireLogin()) return null
          try {
            const res = await uploadAvatarFileApi(file)
            set({ user: res.user })
            return res.avatarUrl
          } catch (err) {
            get().showToast((err as Error).message || '头像上传失败', 'danger')
            return null
          }
        },

        updatePreferences: async (patch) => {
          set((s) => ({
            user: {
              ...s.user,
              preferences: { ...s.user.preferences, ...patch },
            },
            imageModel: patch.defaultImageModel ?? s.imageModel,
            chatModel: patch.defaultChatModel ?? s.chatModel,
            ratio: patch.defaultRatio ?? s.ratio,
            quality: patch.defaultQuality ?? s.quality,
            count: patch.defaultCount ?? s.count,
          }))
          if (!get().loggedIn) return
          try {
            const res = await patchProfileApi({ preferences: patch })
            set({ user: res.user })
          } catch {
            // Keep optimistic local preference
          }
        },

        switchGroup: async (groupId) => {
          if (!get().requireLogin('请先登录后切换创作线路')) return
          try {
            const res = await switchGroupApi(groupId)
            const nextChatList =
              res.availableChatModels && res.availableChatModels.length > 0
                ? res.availableChatModels
                : ['auto']
            set((s) => {
              const validChat = nextChatList.includes(s.chatModel)
                ? s.chatModel
                : nextChatList[0] || 'auto'
              return {
                user: res.user,
                groups: res.groups.length > 0 ? res.groups : s.groups,
                availableImageModels:
                  res.availableImageModels.length > 0
                    ? res.availableImageModels
                    : s.availableImageModels,
                availableChatModels: nextChatList,
                chatModel: validChat,
                account: {
                  ...s.account,
                  groupId: res.user.boundGroupId,
                  groupName: res.user.boundGroupName,
                  allowsImage: res.user.boundGroupAllowsImage,
                },
              }
            })
            get().showToast(
              res.user.boundGroupAllowsImage
                ? `已切换至「${res.user.boundGroupName}」`
                : `已切换至「${res.user.boundGroupName}」（仅对话）`,
              res.user.boundGroupAllowsImage ? 'success' : 'default',
            )
          } catch (err) {
            get().showToast((err as Error).message || '切换线路失败', 'danger')
          }
        },

        syncDedicatedKey: async () => {
          if (!get().requireLogin('请先登录后同步密钥')) return
          try {
            const res = await syncDedicatedKeyApi()
            set((s) => ({
              user: res.user,
              groups: res.groups.length > 0 ? res.groups : s.groups,
              availableImageModels:
                res.availableImageModels.length > 0
                  ? res.availableImageModels
                  : s.availableImageModels,
              availableChatModels:
                res.availableChatModels && res.availableChatModels.length > 0
                  ? res.availableChatModels
                  : s.availableChatModels,
              account: {
                ...s.account,
                groupId: res.user.boundGroupId,
                groupName: res.user.boundGroupName,
                allowsImage: res.user.boundGroupAllowsImage,
              },
            }))
            get().showToast('已同步最新密钥与分组', 'success')
          } catch (err) {
            get().showToast((err as Error).message || '同步失败', 'danger')
          }
        },

        redeemCode: async (code) => {
          if (!get().requireLogin('请先登录后兑换卡密')) {
            return { ok: false, message: '请先登录账号' }
          }
          const trimmed = code.trim()
          if (!trimmed) {
            return { ok: false, message: '请输入充值卡密' }
          }
          try {
            const res = await redeemCodeApi(trimmed)
            if (res.account) {
              set({ account: res.account })
            }
            void get().refreshAccountAndLogs()
            return {
              ok: true,
              message:
                res.addedCredits > 0
                  ? `${res.message}（+${res.addedCredits.toFixed(2)} 积分）`
                  : res.message,
            }
          } catch (err) {
            return {
              ok: false,
              message: (err as Error).message || '兑换失败',
            }
          }
        },

        refreshAccountAndLogs: async () => {
          if (!get().loggedIn) return
          const [summary, logsRes] = await Promise.all([
            fetchAccountSummaryApi().catch(() => null),
            fetchAccountLogsApi(1, 30).catch(() => null),
          ])
          set((s) => ({
            account: summary || s.account,
            logs: logsRes?.items || s.logs,
          }))
        },

        setDraft: (val) =>
          set((s) => {
            const cur = s.sessions.find((it) => it.id === s.activeSessionId)
            const kind = cur?.kind || 'image'
            return kind === 'assistant'
              ? { draft: val, assistantDraft: val }
              : { draft: val, imageDraft: val }
          }),

        triggerPhotoPicker: () =>
          set((s) => ({ photoPickerTrigger: s.photoPickerTrigger + 1 })),

        addRefImage: (url) =>
          set((s) => {
            if (s.refImages.includes(url)) return s
            return {
              refImages:
                s.refImages.length >= 4 ? s.refImages : [...s.refImages, url],
            }
          }),

        uploadRefFiles: async (files) => {
          const list = Array.from(files).slice(0, 4 - get().refImages.length)
          if (list.length === 0) return

          set({ uploadingRef: true })
          try {
            for (const file of list) {
              const saved = await compressAndSaveFileToIndexedDb(file)
              get().addRefImage(saved.objectUrl)
            }
            void get().refreshLocalCacheStats()
          } catch (err) {
            get().showToast(
              (err as Error).message || '读取参考图失败',
              'danger',
            )
          } finally {
            set({ uploadingRef: false })
          }
        },

        removeRefImage: (idx) =>
          set((s) => ({
            refImages: s.refImages.filter((_, i) => i !== idx),
          })),

        moveRefImage: (fromIdx, toIdx) =>
          set((s) => {
            if (
              fromIdx === toIdx ||
              fromIdx < 0 ||
              toIdx < 0 ||
              fromIdx >= s.refImages.length ||
              toIdx >= s.refImages.length
            ) {
              return s
            }
            const next = [...s.refImages]
            const [moved] = next.splice(fromIdx, 1)
            next.splice(toIdx, 0, moved)
            return { refImages: next }
          }),

        clearRefImages: () => set({ refImages: [] }),

        setActiveRecipe: (recipe) => set({ activeRecipe: recipe }),

        expandActiveRecipeToDraft: () =>
          set((s) => {
            if (!s.activeRecipe) return s
            const merged = s.draft.trim()
              ? `${s.activeRecipe.prompt}\n${s.draft.trim()}`
              : s.activeRecipe.prompt
            return { draft: merged, activeRecipe: null }
          }),

        setImageParams: (patch) => set((s) => ({ ...s, ...patch })),

        switchMode: (kind) => {
          const { sessions, activeSessionId, imageDraft, assistantDraft } = get()
          const nextDraft = kind === 'assistant' ? assistantDraft : imageDraft
          const current = sessions.find((s) => s.id === activeSessionId)
          if (current && current.kind === kind) return
          if (current && current.messageCount === 0 && current.messages.length === 0) {
            set({
              draft: nextDraft,
              sessions: sessions.map((s) =>
                s.id === current.id
                  ? {
                      ...s,
                      kind,
                      title: kind === 'image' ? '新创作' : '新助手',
                    }
                  : s,
              ),
            })
            return
          }
          const existingEmpty = sessions.find(
            (s) => s.kind === kind && s.messageCount === 0 && s.messages.length === 0,
          )
          if (existingEmpty) {
            set({ activeSessionId: existingEmpty.id, draft: nextDraft })
          } else {
            const local = makeLocalEmptySession(kind)
            set((s) => ({
              sessions: [local, ...s.sessions],
              activeSessionId: local.id,
              draft: nextDraft,
              drawerOpen: false,
            }))
          }
        },

        createSession: (kind) => {
          const existingEmpty = get().sessions.find(
            (s) => s.kind === kind && s.messageCount === 0 && s.messages.length === 0,
          )
          if (existingEmpty) {
            set((s) => ({
              activeSessionId: existingEmpty.id,
              draft: '',
              imageDraft: kind === 'image' ? '' : s.imageDraft,
              assistantDraft: kind === 'assistant' ? '' : s.assistantDraft,
              refImages: [],
              activeRecipe: kind === 'image' ? null : s.activeRecipe,
              drawerOpen: false,
            }))
            return existingEmpty.id
          }
          const local = makeLocalEmptySession(kind)
          set((s) => ({
            sessions: [local, ...s.sessions],
            activeSessionId: local.id,
            draft: '',
            imageDraft: kind === 'image' ? '' : s.imageDraft,
            assistantDraft: kind === 'assistant' ? '' : s.assistantDraft,
            refImages: [],
            activeRecipe: kind === 'image' ? null : s.activeRecipe,
            drawerOpen: false,
          }))
          return local.id
        },

        selectSession: (id) =>
          set((s) => {
            const target = s.sessions.find((it) => it.id === id)
            const nextDraft =
              target?.kind === 'assistant' ? s.assistantDraft : s.imageDraft
            return {
              activeSessionId: id,
              draft: nextDraft,
              drawerOpen: false,
            }
          }),

        deleteSession: (id) => {
          const prev = get().sessions
          const deleted = prev.find((s) => s.id === id)
          const remaining = prev.filter((s) => s.id !== id)
          const prevActive = get().activeSessionId
          const uKey = currentUserKey()

          if (remaining.length === 0) {
            const fresh = makeLocalEmptySession('image')
            set({ sessions: [fresh], activeSessionId: fresh.id })
          } else {
            set({
              sessions: remaining,
              activeSessionId: prevActive === id ? remaining[0].id : prevActive,
            })
          }

          void removeLocalSession(id)

          if (deleted) {
            get().showToast('已删除会话', 'default', {
              label: '撤销',
              action: () => {
                set({ sessions: prev, activeSessionId: prevActive })
                void saveLocalSession(uKey, deleted)
              },
            })
          }
        },

        sendPrompt: async () => {
          const state = get()
          const rawText = state.draft.trim()
          const recipe = state.activeRecipe
          const refs = [...state.refImages]
          const combinedPrompt = rawText
            ? recipe && !rawText.includes(recipe.prompt.slice(0, 16))
              ? `${recipe.prompt}（补充：${rawText}）`
              : rawText
            : recipe?.prompt || ''

          if (!combinedPrompt && refs.length === 0) return

          if (!state.requireLogin('请先登录后开始创作')) {
            return
          }

          const session = state.sessions.find(
            (s) => s.id === state.activeSessionId,
          )
          if (!session) return

          if (session.kind === 'assistant' && state.assistantStreaming) {
            return
          }

          if (session.kind === 'image' && !state.user.boundGroupAllowsImage) {
            state.showToast('当前线路仅支持对话，请前往设置切换线路', 'danger')
            return
          }

          const displayUserText =
            recipe && (!rawText || rawText === recipe.prompt.trim())
              ? `同款「${recipe.title}」`
              : rawText.length > 90 && recipe
                ? `同款「${recipe.title}」· 已微调提示词`
                : rawText || '参考图创作'

          // Clear composer inputs optimistically for active mode
          set((s) => ({
            draft: '',
            imageDraft: session.kind === 'image' ? '' : s.imageDraft,
            assistantDraft: session.kind === 'assistant' ? '' : s.assistantDraft,
            refImages: [],
            activeRecipe: session.kind === 'image' ? null : s.activeRecipe,
          }))

          const uKey = currentUserKey()

          if (session.kind === 'image') {
            try {
              const encodedRefs = await Promise.all(
                refs.map((u) => resolveUrlToDataUrl(u)),
              )

              const created = await createImageTaskApi({
                sessionId: session.id.startsWith('local-')
                  ? undefined
                  : session.id,
                prompt: combinedPrompt || displayUserText,
                displayText: displayUserText,
                refImages: encodedRefs.filter(Boolean),
                model: state.imageModel,
                ratio: state.ratio,
                count: state.count,
                quality: state.quality,
                recipeSourceId: recipe?.id,
              })

              const singleRefOriginal =
                refs.length === 1 ? refs[0] : undefined
              const localUserMessage: ChatMessageItem = {
                ...created.userMessage,
                refImages: refs.length > 0 ? refs : undefined,
              }

              const taskMeta: PendingTaskMeta = {
                taskId: created.taskId,
                sessionId: created.sessionId,
                messageId: created.assistantMessage.id,
                singleRefOriginal,
              }

              let initialSessionSnapshot: ChatSessionItem | null = null

              set((s) => ({
                activeSessionId:
                  s.activeSessionId === session.id
                    ? created.sessionId
                    : s.activeSessionId,
                pendingTasks: [...s.pendingTasks, taskMeta],
                sessions: s.sessions.map((it) => {
                  if (it.id !== session.id && it.id !== created.sessionId) {
                    return it
                  }
                  const updated: ChatSessionItem = {
                    ...it,
                    id: created.sessionId,
                    title: created.sessionTitle || it.title,
                    messageCount: it.messages.length + 2,
                    updatedAt: '刚刚',
                    messages: [
                      ...it.messages,
                      localUserMessage,
                      created.assistantMessage,
                    ],
                  }
                  initialSessionSnapshot = updated
                  return updated
                }),
              }))

              if (initialSessionSnapshot) {
                void saveLocalSession(uKey, initialSessionSnapshot)
              }

              startPollingTask(taskMeta)
            } catch (err) {
              // Restore draft on request error
              set({
                draft: rawText,
                imageDraft: rawText,
                refImages: refs,
                activeRecipe: recipe,
              })
              get().showToast(
                (err as Error).message || '提交生图任务失败',
                'danger',
              )
            }
          } else {
            // Assistant streaming SSE (in-memory backend + local IndexedDB session persistence)
            const tempUserId = `temp-u-${Date.now()}`
            const tempAsstId = `temp-a-${Date.now() + 1}`
            const priorHistory = session.messages.map((m) => ({
              role: m.role,
              text: m.text,
            }))
            const optimisticUser: ChatMessageItem = {
              id: tempUserId,
              role: 'user',
              text: displayUserText,
              refImages: refs.length > 0 ? refs : undefined,
              createdAt: '刚刚',
            }
            const optimisticAsst: ChatMessageItem = {
              id: tempAsstId,
              role: 'assistant',
              text: '正在构思光影与构图方案…',
              createdAt: '刚刚',
            }

            set((s) => ({
              assistantStreaming: true,
              generatingRecipeMessageId: null,
              sessions: s.sessions.map((it) =>
                it.id === session.id
                  ? {
                      ...it,
                      title:
                        it.messageCount === 0
                          ? displayUserText.slice(0, 18)
                          : it.title,
                      messageCount: it.messageCount + 2,
                      updatedAt: '刚刚',
                      messages: [...it.messages, optimisticUser, optimisticAsst],
                    }
                  : it,
              ),
            }))

            let resolvedSessionId = session.id
            let resolvedAsstId = tempAsstId

            try {
              const encodedRefs = await Promise.all(
                refs.map((u) => resolveUrlToDataUrl(u)),
              )

              await streamAssistantChatApi(
                {
                  sessionId: session.id.startsWith('local-')
                    ? undefined
                    : session.id,
                  text: displayUserText,
                  refImages: encodedRefs.filter(Boolean),
                  history: priorHistory,
                  model: state.chatModel,
                },
                {
                  onMeta: (meta) => {
                    resolvedSessionId = meta.sessionId
                    resolvedAsstId = meta.assistantMessage.id
                    const localUserMsg: ChatMessageItem = {
                      ...meta.userMessage,
                      refImages: refs.length > 0 ? refs : undefined,
                    }
                    set((s) => ({
                      activeSessionId:
                        s.activeSessionId === session.id
                          ? meta.sessionId
                          : s.activeSessionId,
                      sessions: s.sessions.map((it) =>
                        it.id === session.id || it.id === meta.sessionId
                          ? {
                              ...it,
                              id: meta.sessionId,
                              title: meta.sessionTitle || it.title,
                              messages: it.messages.map((m) =>
                                m.id === tempUserId
                                  ? localUserMsg
                                  : m.id === tempAsstId
                                    ? meta.assistantMessage
                                    : m,
                              ),
                            }
                          : it,
                      ),
                    }))
                  },
                  onDelta: (delta) => {
                    const targetMsgId = delta.messageId || resolvedAsstId
                    set((s) => ({
                      generatingRecipeMessageId: delta.generatingRecipe
                        ? targetMsgId
                        : null,
                      sessions: s.sessions.map((it) =>
                        it.id === resolvedSessionId
                          ? {
                              ...it,
                              messages: it.messages.map((m) =>
                                m.id === targetMsgId || m.id === resolvedAsstId
                                  ? {
                                      ...m,
                                      text: delta.text || m.text,
                                      recipes:
                                        delta.recipes && delta.recipes.length > 0
                                          ? delta.recipes
                                          : m.recipes,
                                    }
                                  : m,
                              ),
                            }
                          : it,
                      ),
                    }))
                  },
                  onDone: (done) => {
                    let completedSession: ChatSessionItem | null = null
                    set((s) => ({
                      assistantStreaming: false,
                      generatingRecipeMessageId: null,
                      sessions: s.sessions.map((it) => {
                        if (it.id !== done.sessionId) return it
                        const updated: ChatSessionItem = {
                          ...it,
                          messages: it.messages.map((m) =>
                            m.id === done.message.id ||
                            m.id === resolvedAsstId
                              ? done.message
                              : m,
                          ),
                        }
                        completedSession = updated
                        return updated
                      }),
                    }))
                    if (completedSession) {
                      void saveLocalSession(uKey, completedSession)
                    }
                    void get().refreshAccountAndLogs()
                  },
                  onError: (err) => {
                    set((s) => ({
                      assistantStreaming: false,
                      generatingRecipeMessageId: null,
                      sessions: s.sessions.map((it) =>
                        it.id === resolvedSessionId
                          ? {
                              ...it,
                              messages: it.messages.map((m) =>
                                m.id === (err.messageId || resolvedAsstId)
                                  ? { ...m, text: err.error }
                                  : m,
                              ),
                            }
                          : it,
                      ),
                    }))
                  },
                },
              )
            } catch (err) {
              set({ assistantStreaming: false, generatingRecipeMessageId: null })
              get().showToast(
                (err as Error).message || '助手连接中断',
                'danger',
              )
            }
          }
        },

        cancelGenerationTask: async (messageId) => {
          const pending = get().pendingTasks.find((t) => t.messageId === messageId)
          if (pending) {
            const timer = activePollTimers.get(pending.taskId)
            if (timer) {
              window.clearTimeout(timer)
              activePollTimers.delete(pending.taskId)
            }
            await cancelImageTaskApi(pending.taskId).catch(() => {})
          }
          set((s) => ({
            pendingTasks: s.pendingTasks.filter((t) => t.messageId !== messageId),
            sessions: s.sessions.map((sess) => ({
              ...sess,
              messages: sess.messages.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      outputs: m.outputs?.map((o) =>
                        o.status === 'generating'
                          ? {
                              ...o,
                              status: 'failed' as const,
                              errorMessage: '已取消本次生成',
                            }
                          : o,
                      ),
                    }
                  : m,
              ),
            })),
          }))
          get().showToast('已取消生成')
        },

        retryOutput: async (sessionId, messageId, outputId) => {
          if (!get().requireLogin()) return
          const state = get()
          const sess = state.sessions.find((it) => it.id === sessionId)
          const msgIdx =
            sess?.messages.findIndex((m) => m.id === messageId) ?? -1
          const msg = msgIdx >= 0 ? sess?.messages[msgIdx] : undefined
          const targetOut = msg?.outputs?.find((o) => o.id === outputId)
          const prevUserMsg =
            msgIdx > 0 && sess?.messages[msgIdx - 1]?.role === 'user'
              ? sess.messages[msgIdx - 1]
              : undefined
          const localRefs =
            prevUserMsg?.refImages && prevUserMsg.refImages.length > 0
              ? prevUserMsg.refImages
              : targetOut?.originalUrl
                ? [targetOut.originalUrl]
                : []

          try {
            const encodedRefs = await Promise.all(
              localRefs.map((u) => resolveUrlToDataUrl(u)),
            )
            const lightweightOutputs = (msg?.outputs || []).map((o) => ({
              ...o,
              imageUrl: undefined,
              originalUrl: undefined,
            }))

            const res = await retryImageOutputApi({
              sessionId,
              messageId,
              outputId,
              prompt: targetOut?.prompt || prevUserMsg?.text || '高清质感影像创作',
              model: targetOut?.model || state.imageModel,
              ratio: (targetOut?.size as AspectRatioId) || state.ratio,
              quality: state.quality,
              refImages: encodedRefs.filter(Boolean),
              currentOutputs: lightweightOutputs,
            })

            const taskMeta: PendingTaskMeta = {
              taskId: res.taskId,
              sessionId,
              messageId,
              singleRefOriginal:
                localRefs.length === 1 ? localRefs[0] : undefined,
            }
            set((s) => ({
              pendingTasks: [...s.pendingTasks, taskMeta],
              sessions: s.sessions.map((it) =>
                it.id === sessionId
                  ? {
                      ...it,
                      messages: it.messages.map((m) =>
                        m.id === messageId
                          ? {
                              ...m,
                              outputs: (m.outputs || res.outputs).map((o) =>
                                o.id === outputId
                                  ? {
                                      ...o,
                                      status: 'generating' as const,
                                      progress: 22,
                                      stageText: '重新显影中…',
                                      errorMessage: undefined,
                                    }
                                  : o,
                              ),
                            }
                          : m,
                      ),
                    }
                  : it,
              ),
            }))
            startPollingTask(taskMeta)
          } catch (err) {
            get().showToast((err as Error).message || '重试失败', 'danger')
          }
        },

        applyRecipeToImage: (prompt, refImages) => {
          const { sessions, activeSessionId } = get()
          const current = sessions.find((s) => s.id === activeSessionId)
          let targetId = activeSessionId

          if (!current || current.kind !== 'image') {
            const existingEmpty = sessions.find(
              (s) => s.kind === 'image' && s.messageCount === 0,
            )
            if (existingEmpty) {
              targetId = existingEmpty.id
            } else {
              targetId = get().createSession('image')
            }
          }

          set((s) => ({
            activeSessionId: targetId,
            draft: prompt,
            imageDraft: prompt,
            activeRecipe: null,
            refImages:
              refImages && refImages.length > 0 ? refImages : s.refImages,
          }))
          get().showToast('已带入画图模式', 'success')
        },

        useTemplateForCreation: (item) => {
          const { sessions, activeSessionId } = get()
          const current = sessions.find((s) => s.id === activeSessionId)
          let targetId = activeSessionId

          if (!current || current.kind !== 'image') {
            const existingEmpty = sessions.find(
              (s) => s.kind === 'image' && s.messageCount === 0 && s.messages.length === 0,
            )
            if (existingEmpty) {
              targetId = existingEmpty.id
            } else {
              targetId = get().createSession('image')
            }
          }

          const cachedRatio = getCachedImageRatio(item.coverUrl)
          const inferredRatio: AspectRatioId = cachedRatio
            ? inferAspectRatioId(cachedRatio)
            : '3:4'

          const fullPrompt = (item.prompt || item.title).trim()
          set((s) => {
            const nextRecent = item.coverUrl
              ? [
                  { id: item.id, url: item.coverUrl, label: item.title },
                  ...s.recentTemplateRefs.filter((r) => r.url !== item.coverUrl),
                ].slice(0, 6)
              : s.recentTemplateRefs

            return {
              activeSessionId: targetId,
              draft: fullPrompt,
              imageDraft: fullPrompt,
              ratio: inferredRatio,
              recentTemplateRefs: nextRecent,
              activeRecipe: {
                id: item.id,
                title: item.title,
                coverUrl: item.coverUrl,
                prompt: fullPrompt,
                requiresImage: item.requiresImage,
              },
            }
          })
        },

        loadInspirationFeed: async (params = {}) => {
          const { category = 'all', q = '', page = 1, append = false } = params
          const reqId = ++latestInspirationReqId
          activeInspirationFilter = { category, q }
          set({ inspirationLoading: true })
          try {
            const res = await fetchInspirationFeedApi({
              category,
              q,
              page,
              pageSize: 48,
            })
            if (reqId !== latestInspirationReqId) return
            set((s) => {
              if (!append && category === 'all' && !q && page === 1) {
                return {
                  inspirationItems: res.items,
                  inspirationHasMore: res.hasMore,
                  inspirationLoading: false,
                }
              }
              const mergedMap = new Map<string, InspirationItem>()
              if (append) {
                for (const it of s.inspirationItems) mergedMap.set(it.id, it)
              }
              for (const it of res.items) mergedMap.set(it.id, it)
              return {
                inspirationItems: append
                  ? Array.from(mergedMap.values())
                  : res.items,
                inspirationHasMore: res.hasMore,
                inspirationLoading: false,
              }
            })
          } catch {
            if (reqId === latestInspirationReqId) {
              set({ inspirationLoading: false })
            }
          }
        },

        ensureInspirationDetail: async (id) => {
          const existing =
            get().inspirationItems.find((i) => i.id === id) ||
            get().favoritedItemsList.find((i) => i.id === id)
          if (existing && existing.prompt) return existing
          try {
            const res = await fetchInspirationDetailApi(id)
            set((s) => {
              const existsInList = s.inspirationItems.some(
                (i) => i.id === res.item.id,
              )
              return {
                inspirationItems: existsInList
                  ? s.inspirationItems.map((i) =>
                      i.id === res.item.id ? res.item : i,
                    )
                  : [res.item, ...s.inspirationItems],
              }
            })
            return res.item
          } catch {
            return existing || null
          }
        },

        findWorkOrOutput: (id) => {
          if (!id) return null
          const state = get()
          const inWorks = state.works.find((w) => w.id === id)
          if (inWorks) return { work: inWorks, savedInPortfolio: true }

          const inEphemeral = state.ephemeralWorks.find((w) => w.id === id)
          if (inEphemeral) return { work: inEphemeral, savedInPortfolio: false }

          for (const sess of state.sessions) {
            for (const msg of sess.messages) {
              for (const out of msg.outputs || []) {
                if ((out.workId === id || out.id === id) && out.imageUrl) {
                  return {
                    work: {
                      id: out.workId || out.id,
                      imageUrl: out.imageUrl,
                      thumbUrl: out.imageUrl,
                      originalUrl: out.originalUrl,
                      prompt: out.prompt || '光匣创作',
                      model: out.model || 'gpt-image-2.5',
                      size: out.size || '3:4',
                      aspectRatio: 1.25,
                      publishedPostId: out.publishedPostId ?? null,
                      createdAt: msg.createdAt,
                    },
                    savedInPortfolio: false,
                  }
                }
              }
            }
          }
          return null
        },

        saveWorkManually: async (work) => {
          if (get().works.some((w) => w.id === work.id)) {
            get().showToast('已在个人作品集中', 'default')
            return
          }
          const uKey = currentUserKey()
          await saveLocalWork(uKey, work)
          set((s) => ({
            works: [work, ...s.works],
          }))
          void get().refreshLocalCacheStats()
          get().showToast('已存入本地作品集', 'success')
        },

        toggleLikeItem: async (id) => {
          if (!get().requireLogin('请先登录后点赞收藏')) return
          const prevInspiration = get().inspirationItems
          const prevFavorites = get().favoritedItemsList
          const prevMyPub = get().myPublishedPosts
          const targetItem =
            prevInspiration.find((i) => i.id === id) ||
            prevFavorites.find((i) => i.id === id) ||
            prevMyPub.find((i) => i.id === id)

          const wasActive = Boolean(targetItem?.liked || targetItem?.favorited)
          const nextActive = !wasActive
          const optimisticCount = Math.max(
            0,
            (targetItem?.likesCount ?? 0) + (nextActive ? 1 : -1),
          )

          const applyPatch = (
            active: boolean,
            count: number,
            s: AppState,
          ): Partial<AppState> => {
            const patchItem = (it: InspirationItem): InspirationItem =>
              it.id === id
                ? {
                    ...it,
                    liked: active,
                    favorited: active,
                    likesCount: count,
                  }
                : it
            const baseItem =
              s.inspirationItems.find((i) => i.id === id) ||
              s.favoritedItemsList.find((i) => i.id === id) ||
              s.myPublishedPosts.find((i) => i.id === id) ||
              targetItem
            const nextFavList = active
              ? baseItem
                ? [
                    {
                      ...baseItem,
                      liked: true,
                      favorited: true,
                      likesCount: count,
                    },
                    ...s.favoritedItemsList.filter((f) => f.id !== id),
                  ]
                : s.favoritedItemsList
              : s.favoritedItemsList.filter((f) => f.id !== id)

            return {
              inspirationItems: s.inspirationItems.map(patchItem),
              myPublishedPosts: s.myPublishedPosts.map(patchItem),
              favoritedItemsList: nextFavList,
            }
          }

          set((s) => applyPatch(nextActive, optimisticCount, s))

          try {
            const res = await toggleLikeApi(id)
            set((s) => applyPatch(res.liked, res.likesCount, s))
          } catch (err) {
            set({
              inspirationItems: prevInspiration,
              favoritedItemsList: prevFavorites,
              myPublishedPosts: prevMyPub,
            })
            get().showToast((err as Error).message || '操作失败', 'danger')
          }
        },

        toggleFavoriteItem: async (id) => {
          if (!get().requireLogin('请先登录后收藏灵感')) return
          const prevInspiration = get().inspirationItems
          const prevFavorites = get().favoritedItemsList
          const prevMyPub = get().myPublishedPosts
          const targetItem =
            prevInspiration.find((i) => i.id === id) ||
            prevFavorites.find((i) => i.id === id) ||
            prevMyPub.find((i) => i.id === id)

          const wasActive = Boolean(targetItem?.favorited || targetItem?.liked)
          const nextActive = !wasActive
          const optimisticCount = Math.max(
            0,
            (targetItem?.likesCount ?? 0) + (nextActive ? 1 : -1),
          )

          const applyPatch = (
            active: boolean,
            count: number,
            s: AppState,
          ): Partial<AppState> => {
            const patchItem = (it: InspirationItem): InspirationItem =>
              it.id === id
                ? {
                    ...it,
                    liked: active,
                    favorited: active,
                    likesCount: count,
                  }
                : it
            const baseItem =
              s.inspirationItems.find((i) => i.id === id) ||
              s.favoritedItemsList.find((i) => i.id === id) ||
              s.myPublishedPosts.find((i) => i.id === id) ||
              targetItem
            const nextFavList = active
              ? baseItem
                ? [
                    {
                      ...baseItem,
                      liked: true,
                      favorited: true,
                      likesCount: count,
                    },
                    ...s.favoritedItemsList.filter((f) => f.id !== id),
                  ]
                : s.favoritedItemsList
              : s.favoritedItemsList.filter((f) => f.id !== id)

            return {
              inspirationItems: s.inspirationItems.map(patchItem),
              myPublishedPosts: s.myPublishedPosts.map(patchItem),
              favoritedItemsList: nextFavList,
            }
          }

          set((s) => applyPatch(nextActive, optimisticCount, s))

          try {
            const res = await toggleFavoriteApi(id)
            set((s) => applyPatch(res.favorited, res.likesCount, s))
            get().showToast(
              res.favorited ? '已加入我的收藏' : '已取消收藏',
              'default',
            )
          } catch (err) {
            set({
              inspirationItems: prevInspiration,
              favoritedItemsList: prevFavorites,
              myPublishedPosts: prevMyPub,
            })
            get().showToast((err as Error).message || '操作失败', 'danger')
          }
        },

        deleteWork: async (workId) => {
          const prevWorks = get().works
          const prevItems = get().inspirationItems
          const prevMyPub = get().myPublishedPosts
          const removed = prevWorks.find((w) => w.id === workId)
          if (!removed) return
          const uKey = currentUserKey()

          set({
            works: prevWorks.filter((w) => w.id !== workId),
            myPublishedPosts: removed.publishedPostId
              ? prevMyPub.filter((i) => i.id !== removed.publishedPostId)
              : prevMyPub,
            inspirationItems: removed.publishedPostId
              ? prevItems.filter((i) => i.id !== removed.publishedPostId)
              : prevItems,
          })

          await removeLocalWork(workId)
          if (removed.publishedPostId && get().loggedIn) {
            void unpublishCommunityPostApi(removed.publishedPostId).catch(
              () => {},
            )
          }

          get().showToast('已删除作品', 'default', {
            label: '撤销',
            action: () => {
              set({
                works: prevWorks,
                myPublishedPosts: prevMyPub,
                inspirationItems: prevItems,
              })
              void saveLocalWork(uKey, removed)
              if (removed.publishedPostId && get().loggedIn) {
                void restoreCommunityPostApi(removed.publishedPostId).catch(
                  () => {},
                )
              }
            },
          })
        },

        publishWorkToCommunity: async ({
          work,
          title,
          description,
          category,
          tags,
          showPrompt,
        }) => {
          if (!get().requireLogin('请先登录后发布到灵感广场')) return
          if (get().publishingWork) return
          set({ publishingWork: true })
          try {
            const uKey = currentUserKey()
            const blob = await resolveUrlToBlob(work.imageUrl)
            const ext =
              blob.type === 'image/png'
                ? 'png'
                : blob.type === 'image/jpeg'
                  ? 'jpg'
                  : 'webp'
            const form = new FormData()
            form.append(
              'file',
              new File([blob], `guangxia-square.${ext}`, {
                type: blob.type || 'image/webp',
              }),
            )
            form.append('workId', work.id)
            form.append('title', title)
            form.append('description', description)
            form.append('category', category)
            form.append('tags', JSON.stringify(tags))
            form.append('prompt', work.prompt || '')
            form.append('model', work.model || 'gpt-image-2.5')
            form.append('size', work.size || '3:4')
            form.append('requiresImage', String(Boolean(work.originalUrl)))
            form.append('showPrompt', String(showPrompt))

            const res = await publishCommunityPostApi(form)
            const updatedWork: WorkItem = {
              ...work,
              id: res.workId || work.id,
              publishedPostId: res.post.id,
            }
            await saveLocalWork(uKey, updatedWork)

            const affectedSessions: ChatSessionItem[] = []

            set((s) => {
              const nextSessions = s.sessions.map((sess) => {
                let touched = false
                const nextMessages = sess.messages.map((m) => {
                  if (!m.outputs) return m
                  const nextOutputs = m.outputs.map((o) => {
                    if (o.workId === work.id || o.id === work.id) {
                      touched = true
                      return {
                        ...o,
                        workId: updatedWork.id,
                        publishedPostId: res.post.id,
                      }
                    }
                    return o
                  })
                  return touched ? { ...m, outputs: nextOutputs } : m
                })
                if (touched) {
                  const nextSess = { ...sess, messages: nextMessages }
                  affectedSessions.push(nextSess)
                  return nextSess
                }
                return sess
              })

              return {
                publishWorkTarget: null,
                myPublishedPosts: [
                  res.post,
                  ...s.myPublishedPosts.filter((i) => i.id !== res.post.id),
                ],
                inspirationItems: [
                  res.post,
                  ...s.inspirationItems.filter((i) => i.id !== res.post.id),
                ],
                works: s.works.some(
                  (w) => w.id === work.id || w.id === updatedWork.id,
                )
                  ? s.works.map((w) =>
                      w.id === work.id || w.id === updatedWork.id
                        ? updatedWork
                        : w,
                    )
                  : [updatedWork, ...s.works],
                sessions: nextSessions,
              }
            })

            for (const sess of affectedSessions) {
              void saveLocalSession(uKey, sess)
            }

            get().showToast('作品已发布到灵感广场', 'success')
          } catch (err) {
            get().showToast((err as Error).message || '发布失败', 'danger')
          } finally {
            set({ publishingWork: false })
          }
        },

        unpublishCommunityPost: async (postId) => {
          if (!get().requireLogin()) return
          const prevItems = get().inspirationItems
          const prevMyPub = get().myPublishedPosts
          const prevWorks = get().works
          const uKey = currentUserKey()
          const matchedWorks = prevWorks.filter(
            (w) => w.publishedPostId === postId,
          )
          const affectedSessions: ChatSessionItem[] = []

          set((s) => {
            const nextSessions = s.sessions.map((sess) => {
              let touched = false
              const nextMessages = sess.messages.map((m) => {
                if (!m.outputs) return m
                const nextOutputs = m.outputs.map((o) => {
                  if (o.publishedPostId === postId) {
                    touched = true
                    return { ...o, publishedPostId: null }
                  }
                  return o
                })
                return touched ? { ...m, outputs: nextOutputs } : m
              })
              if (touched) {
                const nextSess = { ...sess, messages: nextMessages }
                affectedSessions.push(nextSess)
                return nextSess
              }
              return sess
            })

            return {
              myPublishedPosts: s.myPublishedPosts.filter(
                (i) => i.id !== postId,
              ),
              inspirationItems: s.inspirationItems.filter(
                (i) => i.id !== postId,
              ),
              works: s.works.map((w) =>
                w.publishedPostId === postId
                  ? { ...w, publishedPostId: null }
                  : w,
              ),
              sessions: nextSessions,
            }
          })

          try {
            await unpublishCommunityPostApi(postId)
            for (const w of matchedWorks) {
              void saveLocalWork(uKey, { ...w, publishedPostId: null })
            }
            for (const sess of affectedSessions) {
              void saveLocalSession(uKey, sess)
            }
            get().showToast('已从灵感广场下架', 'default', {
              label: '撤销',
              action: () => {
                set({
                  myPublishedPosts: prevMyPub,
                  inspirationItems: prevItems,
                  works: prevWorks,
                })
                for (const w of matchedWorks) {
                  void saveLocalWork(uKey, w)
                }
                void restoreCommunityPostApi(postId).catch(() => {})
              },
            })
          } catch (err) {
            set({
              myPublishedPosts: prevMyPub,
              inspirationItems: prevItems,
              works: prevWorks,
            })
            get().showToast((err as Error).message || '下架失败', 'danger')
          }
        },

        refreshLocalCacheStats: async () => {
          const stats = await getLocalCacheStats()
          set({ localCacheSizeLabel: stats.formattedSize })
        },

        clearLocalMediaCache: async () => {
          const uKey = currentUserKey()
          await clearAllLocalCache(uKey)
          const fresh = makeLocalEmptySession('image')
          set({
            works: [],
            ephemeralWorks: [],
            sessions: [fresh],
            activeSessionId: fresh.id,
            refImages: [],
            localCacheSizeLabel: '0 KB',
          })
          get().showToast('已清理本地浏览器缓存', 'success')
        },
      }
    },
    {
      name: 'guangxia-studio-v4',
      partialize: (state) => ({
        imageModel: state.imageModel,
        chatModel: state.chatModel,
        ratio: state.ratio,
        count: state.count,
        quality: state.quality,
        pendingTasks: state.pendingTasks,
        recentTemplateRefs: state.recentTemplateRefs,
      }),
    },
  ),
)

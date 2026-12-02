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
import curatedRaw from '../data/curatedTemplates.json'

interface CuratedRawItem {
  id: number
  title: string
  description: string
  prompt: string
  coverUrl: string
  requiresImage: boolean
  category: Exclude<TemplateCategoryId, 'all' | 'community'>
  tags: string[]
  authorName: string
  aspectRatio: number
  likesCount: number
}

const initialTemplates: InspirationItem[] = (curatedRaw as CuratedRawItem[]).map((t) => ({
  id: `tpl-${t.id}`,
  source: 'template',
  title: t.title,
  description: t.description,
  prompt: t.prompt,
  coverUrl: t.coverUrl,
  requiresImage: t.requiresImage,
  showPrompt: true,
  category: t.category,
  tags: t.tags,
  authorName: t.authorName,
  aspectRatio: t.aspectRatio,
  likesCount: t.likesCount,
  liked: false,
  favorited: false,
  model: 'gpt-image-2.5',
  size: '3:4',
}))

const sampleParkOriginal =
  initialTemplates.find((i) => i.id === 'tpl-4648')?.coverUrl ||
  initialTemplates[4]?.coverUrl ||
  initialTemplates[0]?.coverUrl ||
  ''
const sampleParkResult =
  initialTemplates.find((i) => i.id === 'tpl-30224')?.coverUrl ||
  initialTemplates[0]?.coverUrl ||
  ''
const samplePortraitB = initialTemplates[3]?.coverUrl || initialTemplates[0]?.coverUrl || ''
const sampleProduct =
  initialTemplates.find((i) => i.category === 'product')?.coverUrl ||
  initialTemplates[0]?.coverUrl ||
  ''
const sampleFilm = initialTemplates.find((i) => i.category === 'film')?.coverUrl || samplePortraitB
const sampleFood =
  initialTemplates.find((i) => i.category === 'food')?.coverUrl || initialTemplates[0]?.coverUrl || ''

const initialCommunityPosts: InspirationItem[] = [
  {
    id: 'post-seed-1',
    source: 'community',
    title: '公园午后阳光胶片人像',
    description: '自然窗光色调配轻微胶片颗粒，保留真实五官神态。',
    prompt:
      '保留人物原有五官与服装，转换为 35mm 柯达胶片人像，午后暖金色自然光影与柔和散景。',
    coverUrl: sampleParkResult,
    requiresImage: true,
    showPrompt: true,
    category: 'portrait',
    tags: ['人像写真', '复古胶片'],
    authorName: '林夕',
    isMine: true,
    aspectRatio: 1.33,
    likesCount: 42,
    remixesCount: 19,
    liked: true,
    favorited: false,
    model: 'gpt-image-2.5',
    size: '3:4',
    createdAt: '今天 10:30',
  },
  {
    id: 'post-seed-2',
    source: 'community',
    title: '极简高尔夫俱乐部海报大片',
    description: '室外草地随手拍直出杂志感高级构图。',
    prompt: '杂志级户外运动时尚大片，柔和日光，低饱和高级色调与干净构图。',
    coverUrl: sampleProduct,
    requiresImage: true,
    showPrompt: true,
    category: 'product',
    tags: ['产品棚拍', '时尚大片'],
    authorName: '阿泽影像',
    isMine: false,
    aspectRatio: 1.15,
    likesCount: 86,
    remixesCount: 31,
    liked: false,
    favorited: true,
    model: 'gpt-image-2.5',
    size: '1:1',
    createdAt: '昨天 19:20',
  },
  {
    id: 'post-seed-3',
    source: 'community',
    title: '手冲咖啡馆暖光生活志',
    description: '周末探店顺手拍，奶油日系色调直出。',
    prompt: '日系咖啡馆自然窗光摄影，低饱和奶油米白色调，食物与杯具细节锐利，柔和虚化背景。',
    coverUrl: sampleFood,
    requiresImage: false,
    showPrompt: true,
    category: 'food',
    tags: ['美食摄影', '柔和光影'],
    authorName: '白昼记',
    isMine: false,
    aspectRatio: 1.25,
    likesCount: 53,
    remixesCount: 14,
    liked: false,
    favorited: false,
    model: 'gpt-image-2.5',
    size: '3:4',
    createdAt: '2 天前',
  },
]

const initialWorks: WorkItem[] = [
  {
    id: 'work-1',
    imageUrl: sampleParkResult,
    thumbUrl: sampleParkResult,
    originalUrl: sampleParkOriginal,
    prompt: '保留人物原有五官与服装，转换为 35mm 柯达胶片人像，午后暖金色自然光影。',
    model: 'gpt-image-2.5',
    size: '3:4',
    aspectRatio: 1.33,
    publishedPostId: 'post-seed-1',
    createdAt: '今天 10:24',
  },
  {
    id: 'work-2',
    imageUrl: sampleProduct,
    thumbUrl: sampleProduct,
    prompt: '极简杂志户外造型大片，柔和日光与克制低饱和影调。',
    model: 'gpt-image-2.5',
    size: '1:1',
    aspectRatio: 1.0,
    publishedPostId: null,
    createdAt: '昨天 18:05',
  },
  {
    id: 'work-3',
    imageUrl: sampleFilm,
    thumbUrl: sampleFilm,
    prompt: '传统服饰电影感人像，深邃影调与柔和伦勃朗光。',
    model: 'gpt-image-2.5',
    size: '3:4',
    aspectRatio: 1.33,
    publishedPostId: null,
    createdAt: '昨天 14:12',
  },
  {
    id: 'work-4',
    imageUrl: initialTemplates[1]?.coverUrl || samplePortraitB,
    thumbUrl: initialTemplates[1]?.coverUrl || samplePortraitB,
    prompt: '真人自拍转为手绘卡通双人互动头像，柔和奶油背景。',
    model: 'gpt-image-2.5',
    size: '1:1',
    aspectRatio: 1.0,
    publishedPostId: null,
    createdAt: '3 天前',
  },
  {
    id: 'work-5',
    imageUrl: initialTemplates[2]?.coverUrl || sampleFilm,
    thumbUrl: initialTemplates[2]?.coverUrl || sampleFilm,
    prompt: '精细石墨铅笔素描肖像，细腻纸纹与光影明暗过渡。',
    model: 'gpt-image-2.5',
    size: '3:4',
    aspectRatio: 1.33,
    publishedPostId: null,
    createdAt: '4 天前',
  },
  {
    id: 'work-6',
    imageUrl: sampleFood,
    thumbUrl: sampleFood,
    prompt: '现代咖啡馆木桌食品托盘俯拍，晨光斜射质感。',
    model: 'gpt-image-2.5',
    size: '4:3',
    aspectRatio: 0.85,
    publishedPostId: null,
    createdAt: '5 天前',
  },
]

const initialSessions: ChatSessionItem[] = [
  {
    id: 'sess-empty-1',
    kind: 'image',
    title: '新创作',
    messageCount: 0,
    updatedAt: '刚刚',
    messages: [],
  },
  {
    id: 'sess-demo-image',
    kind: 'image',
    title: '公园午后胶片人像',
    coverUrl: sampleParkResult,
    messageCount: 2,
    updatedAt: '今天 10:24',
    messages: [
      {
        id: 'm-1',
        role: 'user',
        text: '保留人物神态，换成温暖的午后胶片质感，浅景深',
        refImages: [sampleParkOriginal],
        createdAt: '10:23',
      },
      {
        id: 'm-2',
        role: 'assistant',
        text: '',
        model: 'gpt-image-2.5',
        size: '3:4',
        costCredits: 0.4,
        outputs: [
          {
            id: 'out-1',
            status: 'ready',
            imageUrl: sampleParkResult,
            originalUrl: sampleParkOriginal,
            workId: 'work-1',
            publishedPostId: 'post-seed-1',
            prompt: '保留人物神态，换成温暖的午后胶片质感，浅景深',
            model: 'gpt-image-2.5',
            size: '3:4',
          },
          {
            id: 'out-2',
            status: 'ready',
            imageUrl: sampleFilm,
            originalUrl: sampleParkOriginal,
            workId: 'work-3',
            publishedPostId: null,
            prompt: '保留人物神态，换成温暖的午后胶片质感，浅景深',
            model: 'gpt-image-2.5',
            size: '3:4',
          },
        ],
        createdAt: '10:24',
      },
    ],
  },
  {
    id: 'sess-demo-assistant',
    kind: 'assistant',
    title: '咖啡馆电影色调润色',
    messageCount: 2,
    updatedAt: '今天 09:40',
    messages: [
      {
        id: 'ma-1',
        role: 'user',
        text: '把日常咖啡馆照片改成王家卫电影氛围',
        refImages: [sampleFood],
        createdAt: '09:39',
      },
      {
        id: 'ma-2',
        role: 'assistant',
        text: '为你准备了 2 套画面方案：',
        costCredits: 0.02,
        recipes: [
          {
            id: 'rcp-1',
            badge: '暖绿霓虹',
            title: '重庆森林 · 暗调咖啡馆',
            prompt:
              '保留原图构图与主体，重塑为 90 年代香港电影胶片氛围，窗外青绿霓虹映在桌面与玻璃杯边缘，暖琥珀室内台灯补光，35mm 胶片颗粒质感。',
          },
          {
            id: 'rcp-2',
            badge: '胶片余晖',
            title: '花样年华 · 暖琥珀光影',
            prompt:
              '保留原图物体与人物关系，转换为高对比暖琥珀电影色调，百叶窗斜影洒在墙面，浓郁复古红与暗绿层次，慢门空气感。',
          },
        ],
        createdAt: '09:40',
      },
    ],
  },
]

const initialGroups: Sub2GroupItem[] = [
  { id: 12, name: '限时特价', platform: '标准出图通道', rateMultiplier: 1.0, allowImageGeneration: true },
  { id: 18, name: '影像专线 Pro', platform: '高清影像通道', rateMultiplier: 1.2, allowImageGeneration: true },
  { id: 5, name: '纯对话轻量组', platform: '仅对话助手', rateMultiplier: 0.6, allowImageGeneration: false },
]

const initialLogs: UsageLogRecord[] = [
  { id: 'log-1', kind: 'image', title: 'AI 创作 · 2 张 · 高清', meta: '今天 10:24 · Image 2.5', creditsDelta: -0.4, createdAt: '今天 10:24' },
  { id: 'log-2', kind: 'chat', title: '灵感助手 · 提示词润色', meta: '今天 09:40 · 限时特价', creditsDelta: -0.02, createdAt: '今天 09:40' },
  { id: 'log-3', kind: 'redeem', title: '兑换码充值', meta: '昨天 21:15 · ****8A2F', creditsDelta: 100.0, createdAt: '昨天 21:15' },
  { id: 'log-4', kind: 'image', title: '同款创作 · 公园胶片人像', meta: '昨天 14:12 · Image 2.5', creditsDelta: -0.2, createdAt: '昨天 14:12' },
  { id: 'log-5', kind: 'bonus', title: '新用户注册赠金', meta: '11月25日 11:00 · 欢迎礼', creditsDelta: 30.0, createdAt: '11月25日 11:00' },
]

export interface ToastState {
  id: number
  text: string
  tone?: 'default' | 'success' | 'danger'
  undoLabel?: string
  onUndo?: () => void
}

interface AppState {
  loggedIn: boolean
  user: UserProfile
  account: AccountSummary
  groups: Sub2GroupItem[]
  logs: UsageLogRecord[]
  availableImageModels: string[]

  sessions: ChatSessionItem[]
  activeSessionId: string
  draft: string
  refImages: string[]
  activeRecipe: ActiveRecipe | null
  imageModel: string
  ratio: AspectRatioId
  count: number
  quality: ImageQualityId

  inspirationItems: InspirationItem[]
  works: WorkItem[]
  ephemeralWorks: WorkItem[]

  drawerOpen: boolean
  pwaSheetOpen: boolean
  publishWorkTarget: WorkItem | null
  toast: ToastState | null

  showToast: (
    text: string,
    tone?: ToastState['tone'],
    undo?: { label: string; action: () => void },
  ) => void
  dismissToast: () => void
  setDrawerOpen: (open: boolean) => void
  setPwaSheetOpen: (open: boolean) => void
  openPublishSheet: (work: WorkItem | null) => void

  login: (email: string) => void
  register: (email: string) => void
  logout: () => void
  updateProfile: (
    patch: Partial<Pick<UserProfile, 'nickname' | 'bio' | 'avatarUrl' | 'styleTags'>>,
  ) => void
  updatePreferences: (patch: Partial<UserProfile['preferences']>) => void
  switchGroup: (groupId: number) => void
  redeemCode: (code: string) => { ok: boolean; message: string }

  setDraft: (val: string) => void
  addRefImage: (url: string) => void
  removeRefImage: (idx: number) => void
  setActiveRecipe: (recipe: ActiveRecipe | null) => void
  expandActiveRecipeToDraft: () => void
  setImageParams: (
    patch: Partial<{ imageModel: string; ratio: AspectRatioId; count: number; quality: ImageQualityId }>,
  ) => void
  switchMode: (kind: SessionKind) => void
  createSession: (kind: SessionKind) => string
  selectSession: (id: string) => void
  deleteSession: (id: string) => void
  sendPrompt: () => void
  retryOutput: (sessionId: string, messageId: string, outputId: string) => void
  applyRecipeToImage: (prompt: string, refImages?: string[]) => void
  useTemplateForCreation: (item: InspirationItem) => void

  findWorkOrOutput: (id: string | undefined) => { work: WorkItem; savedInPortfolio: boolean } | null
  saveWorkManually: (work: WorkItem) => void
  toggleLikeItem: (id: string) => void
  toggleFavoriteItem: (id: string) => void
  deleteWork: (workId: string) => void
  publishWorkToCommunity: (input: {
    work: WorkItem
    title: string
    description: string
    category: Exclude<TemplateCategoryId, 'all' | 'community'>
    tags: string[]
    showPrompt: boolean
  }) => void
  unpublishCommunityPost: (postId: string) => void
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      loggedIn: true,
      user: {
        id: 'u-local-1',
        sub2apiUserId: 10042,
        email: 'linxi@studio.io',
        nickname: '林夕',
        avatarUrl: sampleParkResult,
        bio: '偏爱 35mm 胶片与自然逆光。',
        styleTags: ['复古胶片', '人像写真', '极简美学'],
        role: 'user',
        preferences: {
          defaultImageModel: 'gpt-image-2.5',
          defaultRatio: '3:4',
          defaultQuality: 'high',
          defaultCount: 1,
          autoSaveWorks: true,
          watermarkFreeDownload: true,
        },
        boundKeyName: '光匣',
        boundKeyMasked: 'sk-gx-••••••••9f2a',
        boundGroupId: 12,
        boundGroupName: '限时特价',
        boundGroupAllowsImage: true,
      },
      account: {
        creditsBalance: 128.5,
        usageCount: 86,
        totalCostCredits: 34.2,
        groupId: 12,
        groupName: '限时特价',
        allowsImage: true,
      },
      groups: initialGroups,
      logs: initialLogs,
      availableImageModels: ['gpt-image-2.5', 'gpt-image-2', 'gpt-image-1'],

      sessions: initialSessions,
      activeSessionId: 'sess-empty-1',
      draft: '',
      refImages: [],
      activeRecipe: null,
      imageModel: 'gpt-image-2.5',
      ratio: '3:4',
      count: 1,
      quality: 'high',

      inspirationItems: [...initialCommunityPosts, ...initialTemplates],
      works: initialWorks,
      ephemeralWorks: [],

      drawerOpen: false,
      pwaSheetOpen: false,
      publishWorkTarget: null,
      toast: null,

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
        window.setTimeout(() => {
          set((s) => (s.toast?.id === id ? { toast: null } : s))
        }, undo ? 4000 : 2400)
      },

      dismissToast: () => set({ toast: null }),
      setDrawerOpen: (open) => set({ drawerOpen: open }),
      setPwaSheetOpen: (open) => set({ pwaSheetOpen: open }),
      openPublishSheet: (work) => set({ publishWorkTarget: work }),

      login: (email) =>
        set((s) => ({
          loggedIn: true,
          user: { ...s.user, email: email.trim() || s.user.email },
        })),

      register: (email) =>
        set((s) => ({
          loggedIn: true,
          user: { ...s.user, email: email.trim() || s.user.email },
          account: { ...s.account, creditsBalance: s.account.creditsBalance + 30 },
        })),

      logout: () => set({ loggedIn: false }),

      updateProfile: (patch) =>
        set((s) => ({
          user: { ...s.user, ...patch },
        })),

      updatePreferences: (patch) =>
        set((s) => ({
          user: { ...s.user, preferences: { ...s.user.preferences, ...patch } },
          imageModel: patch.defaultImageModel ?? s.imageModel,
          ratio: patch.defaultRatio ?? s.ratio,
          quality: patch.defaultQuality ?? s.quality,
          count: patch.defaultCount ?? s.count,
        })),

      switchGroup: (groupId) => {
        const group = get().groups.find((g) => g.id === groupId)
        if (!group) return
        set((s) => ({
          user: {
            ...s.user,
            boundGroupId: group.id,
            boundGroupName: group.name,
            boundGroupAllowsImage: group.allowImageGeneration,
          },
          account: {
            ...s.account,
            groupId: group.id,
            groupName: group.name,
            allowsImage: group.allowImageGeneration,
          },
        }))
        get().showToast(
          group.allowImageGeneration
            ? `已切换至「${group.name}」`
            : `已切换至「${group.name}」（仅对话）`,
          group.allowImageGeneration ? 'success' : 'default',
        )
      },

      redeemCode: (code) => {
        const trimmed = code.trim()
        if (trimmed.length < 6) {
          return { ok: false, message: '卡密格式不正确' }
        }
        const delta = 100
        const masked = `****${trimmed.slice(-4).toUpperCase()}`
        set((s) => ({
          account: {
            ...s.account,
            creditsBalance: Number((s.account.creditsBalance + delta).toFixed(2)),
          },
          logs: [
            {
              id: `log-${Date.now()}`,
              kind: 'redeem',
              title: '兑换码充值',
              meta: `刚刚 · ${masked}`,
              creditsDelta: delta,
              createdAt: '刚刚',
            },
            ...s.logs,
          ],
        }))
        return { ok: true, message: `已充值 +${delta.toFixed(2)} 积分` }
      },

      setDraft: (val) => set({ draft: val }),
      addRefImage: (url) =>
        set((s) => ({
          refImages: s.refImages.length >= 4 ? s.refImages : [...s.refImages, url],
        })),
      removeRefImage: (idx) =>
        set((s) => ({
          refImages: s.refImages.filter((_, i) => i !== idx),
        })),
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
        const { sessions, activeSessionId } = get()
        const current = sessions.find((s) => s.id === activeSessionId)
        if (current && current.kind === kind) return
        if (current && current.messageCount === 0) {
          set({
            sessions: sessions.map((s) =>
              s.id === current.id
                ? { ...s, kind, title: kind === 'image' ? '新创作' : '新助手' }
                : s,
            ),
          })
          return
        }
        const existing = sessions.find((s) => s.kind === kind)
        if (existing) {
          set({ activeSessionId: existing.id })
        } else {
          get().createSession(kind)
        }
      },

      createSession: (kind) => {
        const id = `sess-${Date.now()}`
        const next: ChatSessionItem = {
          id,
          kind,
          title: kind === 'image' ? '新创作' : '新助手',
          messageCount: 0,
          updatedAt: '刚刚',
          messages: [],
        }
        set((s) => ({
          sessions: [next, ...s.sessions],
          activeSessionId: id,
          drawerOpen: false,
        }))
        return id
      },

      selectSession: (id) => set({ activeSessionId: id, drawerOpen: false }),

      deleteSession: (id) => {
        const prev = get().sessions
        const deleted = prev.find((s) => s.id === id)
        const remaining = prev.filter((s) => s.id !== id)
        const prevActive = get().activeSessionId
        if (remaining.length === 0) {
          const fresh: ChatSessionItem = {
            id: `sess-${Date.now()}`,
            kind: 'image',
            title: '新创作',
            messageCount: 0,
            updatedAt: '刚刚',
            messages: [],
          }
          set({ sessions: [fresh], activeSessionId: fresh.id })
        } else {
          set({
            sessions: remaining,
            activeSessionId: prevActive === id ? remaining[0].id : prevActive,
          })
        }
        if (deleted) {
          get().showToast('已删除会话', 'default', {
            label: '撤销',
            action: () => set({ sessions: prev, activeSessionId: prevActive }),
          })
        }
      },

      sendPrompt: () => {
        const state = get()
        const rawText = state.draft.trim()
        const recipe = state.activeRecipe
        const refs = [...state.refImages]
        const combinedPrompt = recipe
          ? rawText
            ? `${recipe.prompt}（补充：${rawText}）`
            : recipe.prompt
          : rawText

        if (!combinedPrompt && refs.length === 0) return

        const session = state.sessions.find((s) => s.id === state.activeSessionId)
        if (!session) return

        if (session.kind === 'image' && !state.user.boundGroupAllowsImage) {
          state.showToast('当前线路仅支持对话', 'danger')
          return
        }

        const nowLabel = new Date().toLocaleTimeString('zh-CN', {
          hour: '2-digit',
          minute: '2-digit',
        })
        const displayUserText = recipe
          ? rawText
            ? `同款「${recipe.title}」· ${rawText}`
            : `同款「${recipe.title}」`
          : rawText || '参考图生成'

        const userMsg: ChatMessageItem = {
          id: `mu-${Date.now()}`,
          role: 'user',
          text: displayUserText,
          refImages: refs,
          createdAt: nowLabel,
        }

        const assistantMsgId = `ma-${Date.now() + 1}`

        if (session.kind === 'image') {
          const count = state.count
          const cost = Number((count * 0.2).toFixed(2))
          const pendingOutputs = Array.from({ length: count }).map((_, i) => ({
            id: `out-${Date.now()}-${i}`,
            status: 'generating' as const,
            progress: Math.min(32, 24 + i * 4),
            stageText: '理解画面描述…',
            prompt: combinedPrompt || displayUserText,
            model: state.imageModel,
            size: state.ratio,
          }))

          const assistantMsg: ChatMessageItem = {
            id: assistantMsgId,
            role: 'assistant',
            text: '',
            model: state.imageModel,
            size: state.ratio,
            costCredits: cost,
            outputs: pendingOutputs,
            createdAt: nowLabel,
          }

          const newTitle =
            session.messageCount === 0 ? displayUserText.slice(0, 18) : session.title

          set((s) => ({
            draft: '',
            refImages: [],
            activeRecipe: null,
            sessions: s.sessions.map((it) =>
              it.id === session.id
                ? {
                    ...it,
                    title: newTitle,
                    messageCount: it.messageCount + 2,
                    updatedAt: '刚刚',
                    messages: [...it.messages, userMsg, assistantMsg],
                  }
                : it,
            ),
          }))

          const tickStage = (progress: number, stageText: string) => {
            set((s) => ({
              sessions: s.sessions.map((it) =>
                it.id === session.id
                  ? {
                      ...it,
                      messages: it.messages.map((m) =>
                        m.id === assistantMsgId
                          ? {
                              ...m,
                              outputs: m.outputs?.map((o, idx) =>
                                o.status === 'generating'
                                  ? {
                                      ...o,
                                      progress: Math.min(96, progress + idx * 3),
                                      stageText,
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
          }

          window.setTimeout(() => tickStage(58, '构图与布光生成中…'), 420)
          window.setTimeout(() => tickStage(88, '胶片细节精修显影中…'), 920)

          window.setTimeout(() => {
            const pool = get().inspirationItems
            const picked = Array.from({ length: count }).map((_, idx) => {
              const tpl = pool[(Date.now() + idx * 7) % Math.min(pool.length, 24)]
              const workId = `work-${Date.now()}-${idx}`
              return {
                work: {
                  id: workId,
                  imageUrl: tpl.coverUrl,
                  thumbUrl: tpl.coverUrl,
                  originalUrl: refs[0] || undefined,
                  prompt: combinedPrompt || displayUserText,
                  model: state.imageModel,
                  size: state.ratio,
                  aspectRatio: tpl.aspectRatio,
                  publishedPostId: null,
                  createdAt: '刚刚',
                } satisfies WorkItem,
                output: {
                  id: `out-done-${Date.now()}-${idx}`,
                  status: 'ready' as const,
                  imageUrl: tpl.coverUrl,
                  originalUrl: refs[0] || undefined,
                  workId,
                  publishedPostId: null,
                  prompt: combinedPrompt || displayUserText,
                  model: state.imageModel,
                  size: state.ratio,
                },
              }
            })

            const generatedWorks = picked.map((p) => p.work)

            set((s) => ({
              account: {
                ...s.account,
                creditsBalance: Math.max(0, Number((s.account.creditsBalance - cost).toFixed(2))),
                usageCount: s.account.usageCount + 1,
                totalCostCredits: Number((s.account.totalCostCredits + cost).toFixed(2)),
              },
              logs: [
                {
                  id: `log-${Date.now()}`,
                  kind: 'image',
                  title: `AI 创作 · ${count} 张`,
                  meta: `刚刚 · ${s.user.boundGroupName}`,
                  creditsDelta: -cost,
                  createdAt: '刚刚',
                },
                ...s.logs,
              ],
              works: s.user.preferences.autoSaveWorks
                ? [...generatedWorks, ...s.works]
                : s.works,
              ephemeralWorks: s.user.preferences.autoSaveWorks
                ? s.ephemeralWorks
                : [...generatedWorks, ...s.ephemeralWorks].slice(0, 30),
              sessions: s.sessions.map((it) =>
                it.id === session.id
                  ? {
                      ...it,
                      coverUrl: picked[0]?.output.imageUrl || it.coverUrl,
                      messages: it.messages.map((m) =>
                        m.id === assistantMsgId
                          ? { ...m, outputs: picked.map((p) => p.output) }
                          : m,
                      ),
                    }
                  : it,
              ),
            }))
          }, 1600)
        } else {
          const assistantMsg: ChatMessageItem = {
            id: assistantMsgId,
            role: 'assistant',
            text: '正在拆解光线与构图要素…',
            costCredits: 0.02,
            createdAt: nowLabel,
          }

          const finalRecipes = [
            {
              id: `rcp-${Date.now()}-1`,
              badge: '胶片自然光',
              title: `${displayUserText.slice(0, 10)} · 胶片质感`,
              prompt: `${displayUserText}，35mm 胶片电影质感，午后柔和侧逆光，细腻肤质与自然发丝，浅景深虚化。`,
            },
            {
              id: `rcp-${Date.now()}-2`,
              badge: '影室棚拍',
              title: `${displayUserText.slice(0, 10)} · 极简杂志`,
              prompt: `${displayUserText}，极简杂志大片构图，柔光箱立体布光，干净中性背景与柔和接触阴影。`,
            },
          ]

          const newTitle =
            session.messageCount === 0 ? displayUserText.slice(0, 18) : session.title

          set((s) => ({
            draft: '',
            refImages: [],
            sessions: s.sessions.map((it) =>
              it.id === session.id
                ? {
                    ...it,
                    title: newTitle,
                    messageCount: it.messageCount + 2,
                    updatedAt: '刚刚',
                    messages: [...it.messages, userMsg, assistantMsg],
                  }
                : it,
            ),
            account: {
              ...s.account,
              creditsBalance: Math.max(0, Number((s.account.creditsBalance - 0.02).toFixed(2))),
              usageCount: s.account.usageCount + 1,
              totalCostCredits: Number((s.account.totalCostCredits + 0.02).toFixed(2)),
            },
          }))

          window.setTimeout(() => {
            set((s) => ({
              sessions: s.sessions.map((it) =>
                it.id === session.id
                  ? {
                      ...it,
                      messages: it.messages.map((m) =>
                        m.id === assistantMsgId
                          ? {
                              ...m,
                              text: '为你整理了 2 套可直接套用的画面方案：',
                              recipes: finalRecipes,
                            }
                          : m,
                      ),
                    }
                  : it,
              ),
            }))
          }, 420)
        }
      },

      retryOutput: (sessionId, messageId, outputId) => {
        const pool = get().inspirationItems
        const tpl = pool[Date.now() % Math.min(pool.length, 24)]
        set((s) => ({
          sessions: s.sessions.map((sess) =>
            sess.id === sessionId
              ? {
                  ...sess,
                  messages: sess.messages.map((m) =>
                    m.id === messageId
                      ? {
                          ...m,
                          outputs: m.outputs?.map((o) =>
                            o.id === outputId
                              ? { ...o, status: 'generating', progress: 35, stageText: '重试中…' }
                              : o,
                          ),
                        }
                      : m,
                  ),
                }
              : sess,
          ),
        }))
        window.setTimeout(() => {
          const workId = `work-${Date.now()}`
          const newWork: WorkItem = {
            id: workId,
            imageUrl: tpl.coverUrl,
            thumbUrl: tpl.coverUrl,
            prompt: '重新显影成片',
            model: get().imageModel,
            size: get().ratio,
            aspectRatio: tpl.aspectRatio,
            publishedPostId: null,
            createdAt: '刚刚',
          }
          set((s) => ({
            works: s.user.preferences.autoSaveWorks ? [newWork, ...s.works] : s.works,
            ephemeralWorks: s.user.preferences.autoSaveWorks
              ? s.ephemeralWorks
              : [newWork, ...s.ephemeralWorks],
            sessions: s.sessions.map((sess) =>
              sess.id === sessionId
                ? {
                    ...sess,
                    messages: sess.messages.map((m) =>
                      m.id === messageId
                        ? {
                            ...m,
                            outputs: m.outputs?.map((o) =>
                              o.id === outputId
                                ? { ...o, status: 'ready', imageUrl: tpl.coverUrl, workId }
                                : o,
                            ),
                          }
                        : m,
                    ),
                  }
                : sess,
            ),
          }))
        }, 1200)
      },

      applyRecipeToImage: (prompt, refImages) => {
        const { sessions } = get()
        let target = sessions.find((s) => s.kind === 'image' && s.messageCount === 0)
        if (!target) {
          const id = get().createSession('image')
          target = get().sessions.find((s) => s.id === id)
        }
        set((s) => ({
          activeSessionId: target ? target.id : s.activeSessionId,
          activeRecipe: null,
          draft: prompt,
          refImages: refImages && refImages.length ? refImages : s.refImages,
        }))
        get().showToast('已填入画图', 'success')
      },

      useTemplateForCreation: (item) => {
        const { sessions } = get()
        let target = sessions.find((s) => s.kind === 'image' && s.messageCount === 0)
        if (!target) {
          const id = get().createSession('image')
          target = get().sessions.find((s) => s.id === id)
        }
        set((s) => ({
          activeSessionId: target ? target.id : s.activeSessionId,
          draft: '',
          activeRecipe: {
            id: item.id,
            title: item.title,
            coverUrl: item.coverUrl,
            prompt: item.prompt,
            requiresImage: item.requiresImage,
          },
        }))
      },

      findWorkOrOutput: (id) => {
        if (!id) return null
        const saved = get().works.find((w) => w.id === id)
        if (saved) return { work: saved, savedInPortfolio: true }

        const eph = get().ephemeralWorks.find((w) => w.id === id)
        if (eph) return { work: eph, savedInPortfolio: false }

        for (const sess of get().sessions) {
          for (const msg of sess.messages) {
            const out = msg.outputs?.find((o) => o.workId === id || o.id === id)
            if (out && out.imageUrl) {
              return {
                work: {
                  id: out.workId || out.id,
                  imageUrl: out.imageUrl,
                  thumbUrl: out.imageUrl,
                  originalUrl: out.originalUrl,
                  prompt: out.prompt || msg.text || '',
                  model: out.model || msg.model || 'gpt-image-2.5',
                  size: out.size || msg.size || '3:4',
                  aspectRatio: 1.33,
                  publishedPostId: out.publishedPostId ?? null,
                  createdAt: msg.createdAt,
                },
                savedInPortfolio: false,
              }
            }
          }
        }
        return null
      },

      saveWorkManually: (work) => {
        if (get().works.some((w) => w.id === work.id)) return
        set((s) => ({
          works: [work, ...s.works],
          ephemeralWorks: s.ephemeralWorks.filter((w) => w.id !== work.id),
        }))
        get().showToast('已存入作品集', 'success')
      },

      toggleLikeItem: (id) =>
        set((s) => ({
          inspirationItems: s.inspirationItems.map((it) =>
            it.id === id
              ? {
                  ...it,
                  liked: !it.liked,
                  likesCount: Math.max(0, it.likesCount + (it.liked ? -1 : 1)),
                }
              : it,
          ),
        })),

      toggleFavoriteItem: (id) => {
        const target = get().inspirationItems.find((i) => i.id === id)
        set((s) => ({
          inspirationItems: s.inspirationItems.map((it) =>
            it.id === id ? { ...it, favorited: !it.favorited } : it,
          ),
        }))
        if (target) {
          get().showToast(target.favorited ? '已取消收藏' : '已收藏', 'success')
        }
      },

      deleteWork: (workId) => {
        const prevWorks = get().works
        const prevItems = get().inspirationItems
        const work = prevWorks.find((w) => w.id === workId)
        set({
          works: prevWorks.filter((w) => w.id !== workId),
          inspirationItems: work?.publishedPostId
            ? prevItems.filter((it) => it.id !== work.publishedPostId)
            : prevItems,
        })
        get().showToast('已删除作品', 'default', {
          label: '撤销',
          action: () => set({ works: prevWorks, inspirationItems: prevItems }),
        })
      },

      publishWorkToCommunity: ({ work, title, description, category, tags, showPrompt }) => {
        const postId = `post-${Date.now()}`
        const user = get().user
        const savedWork = get().works.some((w) => w.id === work.id)
        const newPost: InspirationItem = {
          id: postId,
          source: 'community',
          title: title.trim() || '我的作品',
          description: description.trim(),
          prompt: showPrompt ? work.prompt : '',
          coverUrl: work.imageUrl, // 公开成片封面
          requiresImage: Boolean(work.originalUrl),
          showPrompt,
          category,
          tags: tags.length ? tags : ['人像写真'],
          authorName: user.nickname || '光匣创作者',
          authorAvatar: user.avatarUrl,
          isMine: true,
          aspectRatio: work.aspectRatio,
          likesCount: 0,
          remixesCount: 0,
          liked: false,
          favorited: false,
          model: work.model,
          size: work.size,
          createdAt: '刚刚',
        }

        set((s) => ({
          inspirationItems: [newPost, ...s.inspirationItems],
          works: savedWork
            ? s.works.map((w) => (w.id === work.id ? { ...w, publishedPostId: postId } : w))
            : [{ ...work, publishedPostId: postId }, ...s.works],
          ephemeralWorks: s.ephemeralWorks.filter((w) => w.id !== work.id),
          sessions: s.sessions.map((sess) => ({
            ...sess,
            messages: sess.messages.map((m) => ({
              ...m,
              outputs: m.outputs?.map((o) =>
                o.workId === work.id ? { ...o, publishedPostId: postId } : o,
              ),
            })),
          })),
          publishWorkTarget: null,
        }))
        get().showToast('已发布到灵感广场', 'success')
      },

      unpublishCommunityPost: (postId) => {
        const prevItems = get().inspirationItems
        const prevWorks = get().works
        set((s) => ({
          inspirationItems: s.inspirationItems.filter((it) => it.id !== postId),
          works: s.works.map((w) =>
            w.publishedPostId === postId ? { ...w, publishedPostId: null } : w,
          ),
          sessions: s.sessions.map((sess) => ({
            ...sess,
            messages: sess.messages.map((m) => ({
              ...m,
              outputs: m.outputs?.map((o) =>
                o.publishedPostId === postId ? { ...o, publishedPostId: null } : o,
              ),
            })),
          })),
        }))
        get().showToast('已从灵感广场移除', 'default', {
          label: '撤销',
          action: () => set({ inspirationItems: prevItems, works: prevWorks }),
        })
      },
    }),
    {
      name: 'guangxia-studio-v2',
      partialize: (state) => ({
        loggedIn: state.loggedIn,
        user: state.user,
        account: state.account,
        logs: state.logs,
        sessions: state.sessions,
        activeSessionId: state.activeSessionId,
        draft: state.draft,
        activeRecipe: state.activeRecipe,
        imageModel: state.imageModel,
        ratio: state.ratio,
        count: state.count,
        quality: state.quality,
        works: state.works,
        ephemeralWorks: state.ephemeralWorks,
      }),
    },
  ),
)

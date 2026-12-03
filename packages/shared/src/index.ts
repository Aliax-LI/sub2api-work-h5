export type SessionKind = 'image' | 'assistant'

export type TemplateCategoryId =
  | 'all'
  | 'community'
  | 'portrait'
  | 'film'
  | 'product'
  | 'poster'
  | 'anime'
  | '3d'
  | 'scene'
  | 'food'

export interface CategoryOption {
  id: TemplateCategoryId
  label: string
}

export const INSPIRATION_CATEGORIES: CategoryOption[] = [
  { id: 'all', label: '精选' },
  { id: 'community', label: '广场' },
  { id: 'portrait', label: '人像' },
  { id: 'film', label: '胶片' },
  { id: 'product', label: '商业' },
  { id: 'poster', label: '海报' },
  { id: 'anime', label: '插画' },
  { id: '3d', label: '潮玩' },
  { id: 'scene', label: '空间' },
  { id: 'food', label: '美食' },
]

export const PUBLISH_CATEGORIES: Array<{
  id: Exclude<TemplateCategoryId, 'all' | 'community'>
  label: string
}> = [
  { id: 'portrait', label: '人像' },
  { id: 'film', label: '胶片' },
  { id: 'product', label: '商业' },
  { id: 'poster', label: '海报' },
  { id: 'anime', label: '插画' },
  { id: '3d', label: '潮玩' },
  { id: 'scene', label: '空间' },
  { id: 'food', label: '美食' },
]

export const INSPIRATION_STYLE_TAGS = [
  '全部',
  '人像写真',
  '电影感',
  '复古胶片',
  '时尚大片',
  '产品棚拍',
  '二次元',
  '插画绘本',
  '3D 潮玩',
  '创意海报',
  '自然风光',
  '城市街景',
  '美食摄影',
  '新中式国风',
  '极简美学',
] as const

export type AspectRatioId = 'auto' | '1:1' | '3:4' | '4:3' | '9:16' | '16:9'
export type ImageQualityId = 'auto' | 'low' | 'medium' | 'high'

export const ASPECT_RATIOS: Array<{ id: AspectRatioId; label: string; sizeValue: string }> = [
  { id: 'auto', label: '自动', sizeValue: 'auto' },
  { id: '1:1', label: '1:1', sizeValue: '1024x1024' },
  { id: '3:4', label: '3:4', sizeValue: '1024x1536' },
  { id: '4:3', label: '4:3', sizeValue: '1536x1024' },
  { id: '9:16', label: '9:16', sizeValue: '1024x1536' },
  { id: '16:9', label: '16:9', sizeValue: '1536x1024' },
]

export const IMAGE_COUNTS = [1, 2, 3, 4] as const

export const IMAGE_QUALITIES: Array<{ id: ImageQualityId; label: string }> = [
  { id: 'auto', label: '自动' },
  { id: 'low', label: '标准' },
  { id: 'medium', label: '精致' },
  { id: 'high', label: '高清' },
]

export interface UserPreferences {
  defaultImageModel: string
  defaultChatModel: string
  defaultRatio: AspectRatioId
  defaultQuality: ImageQualityId
  defaultCount: number
  autoSaveWorks: boolean
  watermarkFreeDownload: boolean
}

export interface UserProfile {
  id: string
  sub2apiUserId: number
  email: string
  nickname: string
  avatarUrl: string
  bio: string
  styleTags: string[]
  role: 'user' | 'admin'
  preferences: UserPreferences
  boundKeyName: string
  boundKeyMasked: string
  boundGroupId: number
  boundGroupName: string
  boundGroupAllowsImage: boolean
}

export interface Sub2GroupItem {
  id: number
  name: string
  platform?: string
  rateMultiplier?: number
  allowImageGeneration: boolean
}

export interface AccountSummary {
  creditsBalance: number
  usageCount: number
  totalCostCredits: number
  groupId: number
  groupName: string
  allowsImage: boolean
}

export interface UsageLogRecord {
  id: string
  kind: 'image' | 'chat' | 'redeem' | 'bonus'
  title: string
  meta: string
  creditsDelta: number
  createdAt: string
}

export interface InspirationItem {
  id: string
  source: 'template' | 'community'
  title: string
  description: string
  prompt: string
  coverUrl: string
  requiresImage: boolean
  showPrompt: boolean
  category: Exclude<TemplateCategoryId, 'all' | 'community'>
  tags: string[]
  authorName: string
  authorAvatar?: string
  isMine?: boolean
  aspectRatio: number
  likesCount: number
  remixesCount?: number
  liked?: boolean
  favorited?: boolean
  model?: string
  size?: string
  createdAt?: string
}

export interface ActiveRecipe {
  id: string
  title: string
  coverUrl: string
  prompt: string
  requiresImage: boolean
}

export interface WorkItem {
  id: string
  imageUrl: string
  thumbUrl: string
  originalUrl?: string
  prompt: string
  model: string
  size: string
  aspectRatio: number
  templateId?: number
  publishedPostId?: string | null
  createdAt: string
}

export interface PromptRecipe {
  id: string
  badge: string
  title: string
  prompt: string
}

export interface GeneratedOutput {
  id: string
  status: 'ready' | 'generating' | 'failed'
  imageUrl?: string
  originalUrl?: string
  progress?: number
  stageText?: string
  workId?: string
  publishedPostId?: string | null
  errorMessage?: string
  prompt?: string
  model?: string
  size?: string
}

export interface ChatMessageItem {
  id: string
  role: 'user' | 'assistant'
  text: string
  refImages?: string[]
  outputs?: GeneratedOutput[]
  recipes?: PromptRecipe[]
  costCredits?: number
  model?: string
  size?: string
  createdAt: string
}

export interface ChatSessionItem {
  id: string
  kind: SessionKind
  title: string
  coverUrl?: string
  messageCount: number
  updatedAt: string
  messages: ChatMessageItem[]
}

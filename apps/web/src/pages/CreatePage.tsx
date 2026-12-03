import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowDown,
  ArrowRight,
  Bookmark,
  Check,
  Columns2,
  Copy,
  Download,
  History,
  PenLine,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  SquarePen,
  X,
} from 'lucide-react'
import type {
  AspectRatioId,
  InspirationItem,
  SessionKind,
  TemplateCategoryId,
  WorkItem,
} from '@guangxia/shared'
import { useAppStore } from '../stores/useAppStore'
import { SegmentedControl } from '../components/SegmentedControl'
import { ComposerDock } from '../components/ComposerDock'
import { TabBar } from '../components/TabBar'
import { ImageLightbox } from '../components/ImageLightbox'
import { buildFileDownloadUrl } from '../lib/api'
import { triggerImageDownload } from '../lib/localMediaDb'

const HERO_SHOWCASE_PRESETS: Array<{
  title: string
  desc: string
  modelBadge: string
  ratio: AspectRatioId
  category: TemplateCategoryId
  matchRe: RegExp
  excludeRe?: RegExp
  prompt: string
}> = [
  {
    title: '质感胶片人像',
    desc: '用复古胶片色彩与柔和自然光，呈现细腻肤质与生动神态。',
    modelBadge: 'Image 2.5',
    ratio: '3:4',
    category: 'film',
    matchRe: /胶片|逆光|电影感|肖像/,
    prompt:
      '超写实 35mm 柯达胶片质感人像，午后温暖侧逆光柔和勾勒发丝轮廓，细腻真实肌肤纹理与自然通透色彩，85mm 定焦浅景深散景，情绪松弛自然，无文字无水印。',
  },
  {
    title: '商品图场景合成',
    desc: '暖金光影搭配天然石材布景，打造高级商业静物大片。',
    modelBadge: 'Image 2.5',
    ratio: '4:3',
    category: 'product',
    matchRe: /香|瓶|杯|咖啡|托盘|护肤|腕表|耳机|样机|包装/,
    excludeRe: /肖像|人像|女孩|女性|男子|男性/,
    prompt:
      '高端商业静物摄影，极简磨砂玻璃香氛瓶置于天然肌理洞石台面，干燥枝条光影斜射，暖金色摄影棚柔光漫反射，立体通透玻璃折射与细腻材质细节，杂志级商业画质。',
  },
  {
    title: '杂志感创意海报',
    desc: '融合先锋构图与呼吸感留白排版，生成品牌级视觉封面。',
    modelBadge: 'Image 2.5',
    ratio: '3:4',
    category: 'poster',
    matchRe: /海报|杂志|视觉|封面|展览/,
    prompt:
      '极简现代主义展览视觉海报构图，柔和自然侧光与克制低饱和高级灰配色，主体置于黄金视觉焦点，上方与边缘预留呼吸感纯净版式空间，细腻纸张印刷肌理。',
  },
]

const ASSISTANT_STARTERS: Array<{
  title: string
  meta: string
  category: TemplateCategoryId
  prompt: string
}> = [
  {
    title: '质感胶片人像',
    meta: '复古色彩与柔和逆光神态',
    category: 'film',
    prompt: '帮我写 2 套适合海边或街头的 35mm 质感胶片人像出图描述，兼顾柔和逆光与真实肤质。',
  },
  {
    title: '日常照片改电影感',
    meta: '保留构图，重塑故事感光影',
    category: 'portrait',
    prompt: '我想把一张日常随手拍改成更有故事感的电影胶片色调，帮我整理几组改图描述。',
  },
  {
    title: '高级感商品静物',
    meta: '石材柔光布景，突出器物细节',
    category: 'product',
    prompt: '帮我设计一套极简香氛瓶商业棚拍的构图、台面材质和柔光布光描述。',
  },
  {
    title: '杂志感活动海报',
    meta: '兼顾主视觉氛围与留白排版',
    category: 'poster',
    prompt: '我想生成一张周末咖啡市集的竖版杂志感主视觉图，给我 2 套不同风格方案。',
  },
]

const ASSISTANT_CHIPS: Array<{ label: string; draft: string }> = [
  { label: '扩写提示词', draft: '帮我把这个简单画面扩写成细节丰富的出图描述：' },
  { label: '反推同款词', draft: '参考我上传的这张图，帮我提炼一套同款光影与风格描述。' },
  { label: '推荐光影风格', draft: '拍室内窗边人像，有哪些好看的光影和胶片色调方案？' },
]

function renderFormattedAssistantText(text: string) {
  const lines = text.split('\n')
  return (
    <div className="space-y-1.5 text-[14px] leading-relaxed text-[var(--ink-primary)]">
      {lines.map((rawLine, lineIdx) => {
        const trimmed = rawLine.trim()
        if (!trimmed) return <div key={lineIdx} className="h-1" />
        const bulletMatch = /^[-•*]\s+(.*)$/.exec(trimmed)
        const content = bulletMatch ? bulletMatch[1] : trimmed
        const parts = content.split(/(\*\*[^*]+\*\*)/g)
        const rendered = parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return (
              <strong key={pIdx} className="font-semibold text-[var(--ink-primary)]">
                {part.slice(2, -2)}
              </strong>
            )
          }
          return <span key={pIdx}>{part}</span>
        })

        if (bulletMatch) {
          return (
            <div key={lineIdx} className="flex items-start gap-2 pl-0.5">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[var(--ink-secondary)] shrink-0" />
              <p className="flex-1">{rendered}</p>
            </div>
          )
        }
        return <p key={lineIdx}>{rendered}</p>
      })}
    </div>
  )
}

function UserPromptBubble({
  text,
  onCopy,
}: {
  text: string
  onCopy: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const isLong = text.length > 72

  return (
    <div className="max-w-[85%] px-3.5 py-2.5 rounded-[20px] rounded-br-[6px] bg-[var(--obsidian)] text-white text-[14px] leading-relaxed shadow-[var(--shadow-card)]">
      <p className={isLong && !expanded ? 'line-clamp-3' : 'whitespace-pre-wrap'}>
        {text}
      </p>
      {isLong && (
        <div className="mt-1.5 pt-1.5 border-t border-white/12 flex items-center justify-between gap-3 text-[12px] text-white/75">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="font-medium hover:text-white"
          >
            {expanded ? '收起' : '展开全文'}
          </button>
          <button
            type="button"
            onClick={onCopy}
            className="flex items-center gap-1 hover:text-white"
          >
            <Copy className="w-3 h-3" />
            <span>复制</span>
          </button>
        </div>
      )}
    </div>
  )
}

function GeneratingCard({
  stageText,
  progress,
  size,
  onCancel,
}: {
  stageText?: string
  progress?: number
  size?: string
  onCancel: () => void
}) {
  const [elapsed, setElapsed] = useState(1)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsed((s) => s + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  const aspectClass =
    size === '1:1'
      ? 'aspect-square max-w-[250px]'
      : size === '4:3' || size === '16:9'
        ? 'aspect-[4/3] max-w-[290px]'
        : 'aspect-[3/4] max-w-[250px]'

  const pct = Math.max(8, Math.min(98, progress ?? 22))

  return (
    <div
      className={`${aspectClass} w-full rounded-[20px] shimmer-develop border border-[var(--border-subtle)] shadow-[var(--shadow-card)] p-3.5 flex flex-col justify-between`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="px-2.5 py-1 rounded-full bg-white/90 text-[12px] font-semibold text-[var(--ink-primary)] truncate">
          {stageText || '解析构图与主体…'}
        </span>
        <button
          type="button"
          onClick={onCancel}
          aria-label="取消本次生成"
          className="h-7 px-2 rounded-full bg-black/8 hover:bg-black/14 text-[12px] font-medium text-[var(--ink-secondary)] flex items-center gap-0.5 shrink-0 press-scale"
        >
          <X className="w-3 h-3" />
          <span>取消</span>
        </button>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-[12px] font-mono-num text-[var(--ink-secondary)]">
          <span>已用时 {elapsed}s</span>
          <span className="font-semibold text-[var(--ink-primary)]">{pct}%</span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-white/85 overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--obsidian)] transition-all duration-500 ease-[var(--ease-out-expo)]"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  )
}

export function CreatePage() {
  const navigate = useNavigate()
  const {
    loggedIn,
    account,
    sessions,
    activeSessionId,
    switchMode,
    createSession,
    setDrawerOpen,
    setDraft,
    addRefImage,
    refImages,
    setImageParams,
    setActiveRecipe,
    sendPrompt,
    cancelGenerationTask,
    triggerPhotoPicker,
    useTemplateForCreation,
    applyRecipeToImage,
    retryOutput,
    openPublishSheet,
    saveWorkManually,
    inspirationItems,
    generatingRecipeMessageId,
    works,
    user,
    showToast,
  } = useAppStore()

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) || sessions[0]
  const mode: SessionKind = activeSession?.kind || 'image'
  const messages = activeSession?.messages || []

  const [shuffleStep, setShuffleStep] = useState(0)
  const [lightboxState, setLightboxState] = useState<{
    images: string[]
    index: number
    compareOriginalUrl?: string
    initialCompareMode?: boolean
    canEditResult?: boolean
  } | null>(null)
  const [showScrollBottom, setShowScrollBottom] = useState(false)

  const scrollRef = useRef<HTMLDivElement | null>(null)

  const heroCards = useMemo(() => {
    const pool = inspirationItems.filter((i) => i.coverUrl)
    return HERO_SHOWCASE_PRESETS.map((preset, idx) => {
      const exactMatch = pool.find(
        (tpl) =>
          preset.matchRe.test(`${tpl.title} ${tpl.tags.join(' ')}`) &&
          (!preset.excludeRe || !preset.excludeRe.test(tpl.title)),
      )
      const catMatch = pool.find(
        (tpl) =>
          tpl.category === preset.category &&
          (!preset.excludeRe || !preset.excludeRe.test(tpl.title)),
      )
      const fallback = pool[(idx * 5 + 2) % Math.max(1, pool.length)]
      const chosen = exactMatch || catMatch || fallback
      return {
        ...preset,
        coverUrl: chosen?.coverUrl || '',
      }
    })
  }, [inspirationItems])

  const featuredFour = useMemo<InspirationItem[]>(() => {
    const templates = inspirationItems.filter((i) => i.source === 'template')
    if (templates.length <= 4) return templates
    const start = (shuffleStep * 4 + 3) % templates.length
    const list: InspirationItem[] = []
    for (let i = 0; i < 4; i++) {
      list.push(templates[(start + i) % templates.length])
    }
    return list
  }, [inspirationItems, shuffleStep])

  const assistantRows = useMemo(() => {
    const fallbackPool = inspirationItems.filter((i) => i.coverUrl)
    return ASSISTANT_STARTERS.map((item, idx) => {
      const matched =
        inspirationItems.find(
          (tpl) => tpl.category === item.category && tpl.coverUrl,
        ) || fallbackPool[(idx * 3 + 1) % Math.max(1, fallbackPool.length)]
      return {
        ...item,
        thumbUrl: matched?.coverUrl || '',
      }
    })
  }, [inspirationItems])

  // Signature of latest message/output state so scroll stays pinned when recipes/images finish
  const threadActivitySig = useMemo(() => {
    const last = messages[messages.length - 1]
    if (!last) return 'empty'
    const outStatuses = (last.outputs || []).map((o) => o.status).join(',')
    const rcpLen = last.recipes?.length || 0
    return `${activeSessionId}|${messages.length}|${last.id}|${outStatuses}|${rcpLen}|${generatingRecipeMessageId || ''}`
  }, [activeSessionId, messages, generatingRecipeMessageId])

  const scrollToLatest = (smooth = true) => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    })
  }

  useEffect(() => {
    if (messages.length > 0) {
      scrollToLatest(true)
    } else if (scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
  }, [threadActivitySig, messages.length, mode])

  const handleScroll = () => {
    const el = scrollRef.current
    if (!el) return
    const distanceFromBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight
    setShowScrollBottom(distanceFromBottom > 140 && messages.length > 0)
  }

  const handleQuickPrompt = (prompt: string, autoSend = false) => {
    setDraft(prompt)
    if (autoSend) {
      window.setTimeout(() => {
        void sendPrompt()
      }, 20)
    }
  }

  const handleTryShowcase = (card: (typeof heroCards)[number]) => {
    setActiveRecipe(null)
    setDraft(card.prompt)
    setImageParams({ ratio: card.ratio })
    showToast(`已填入「${card.title}」描述`)
  }

  const handleApplyFeaturedTemplate = (item: InspirationItem) => {
    useTemplateForCreation(item)
    if (item.requiresImage && refImages.length === 0) {
      triggerPhotoPicker()
    } else {
      showToast(`已载入同款「${item.title.slice(0, 10)}」`)
    }
  }

  const handleDownloadImage = (imageUrl: string, id: string) => {
    const filename = `guangxia-${id.slice(0, 8)}.jpg`
    void triggerImageDownload(imageUrl, filename, buildFileDownloadUrl)
    showToast('已开始保存高清原图', 'success')
  }

  const isSavedWork = (workId?: string) =>
    Boolean(workId && works.some((w) => w.id === workId))

  const buildWorkFromOutput = (
    o: {
      id: string
      workId?: string
      imageUrl?: string
      originalUrl?: string
      prompt?: string
      model?: string
      size?: string
      publishedPostId?: string | null
    },
    fallbackOriginalUrl?: string,
  ): WorkItem => ({
    id: o.workId || o.id,
    imageUrl: o.imageUrl || '',
    thumbUrl: o.imageUrl || '',
    originalUrl: o.originalUrl || fallbackOriginalUrl,
    prompt: o.prompt || 'AI 影像创作',
    model: o.model || 'gpt-image-2.5',
    size: o.size || '3:4',
    aspectRatio: 0.75,
    publishedPostId: o.publishedPostId ?? null,
    createdAt: '刚刚',
  })

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)] relative">
      {/* Floating Translucent Glass Header */}
      <header className="shrink-0 z-20 glass-bar border-b border-[var(--border-subtle)] px-3 h-13 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="历史会话"
          className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ink-primary)] hover:bg-[var(--bg-recessed)] press-scale"
        >
          <History className="w-5 h-5" />
        </button>

        <SegmentedControl
          ariaLabel="创作模式切换"
          size="sm"
          value={mode}
          onChange={switchMode}
          options={[
            { value: 'image', label: '画图' },
            { value: 'assistant', label: '助手' },
          ]}
        />

        <div className="flex items-center gap-1">
          {loggedIn && (
            <button
              type="button"
              onClick={() => navigate('/credits')}
              aria-label="查看创作积分"
              className="h-8 px-2.5 rounded-full bg-[var(--bg-recessed)] text-[12px] font-semibold font-mono-num text-[var(--ink-primary)] flex items-center gap-1 press-scale"
            >
              <Sparkles className="w-3 h-3" />
              <span>{Math.round(account.creditsBalance)}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => createSession(mode)}
            aria-label="新建会话"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ink-primary)] hover:bg-[var(--bg-recessed)] press-scale"
          >
            <SquarePen className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Scrollable Workspace / Thread */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto no-scrollbar relative"
      >
        {messages.length === 0 ? (
          mode === 'image' ? (
            <div className="pt-3.5 pb-4 space-y-3.5">
              {!user.boundGroupAllowsImage && (
                <div className="px-4">
                  <button
                    type="button"
                    onClick={() => navigate('/settings')}
                    className="w-full px-3.5 py-2.5 rounded-[16px] bg-[var(--status-warning-soft)] border border-[rgba(146,64,14,0.18)] flex items-center justify-between gap-2 text-left press-scale"
                  >
                    <span className="text-[12px] font-medium text-[var(--status-warning)]">
                      当前线路「{user.boundGroupName}」仅支持对话，点此切换生图线路
                    </span>
                    <ArrowRight className="w-4 h-4 text-[var(--status-warning)] shrink-0" />
                  </button>
                </div>
              )}

              <div className="px-4">
                <h1 className="text-[21px] leading-tight font-bold tracking-tight text-[var(--ink-primary)]">
                  你好，想创作什么？
                </h1>
              </div>

              {/* Horizontal Editorial Showcase Cards */}
              <div
                aria-label="场景推荐"
                className="flex items-stretch gap-3 overflow-x-auto no-scrollbar px-4 snap-x snap-mandatory"
              >
                {heroCards.map((card, idx) => (
                  <div
                    key={card.title}
                    onClick={() => handleTryShowcase(card)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        handleTryShowcase(card)
                      }
                    }}
                    style={{ animationDelay: `${idx * 45}ms` }}
                    className="w-[238px] shrink-0 snap-start rounded-[18px] overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] flex flex-col cursor-pointer press-scale anim-card-in"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--bg-recessed)]">
                      {card.coverUrl ? (
                        <img
                          src={card.coverUrl}
                          alt={card.title}
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <div className="w-full h-full shimmer-develop" />
                      )}
                      <div className="absolute inset-x-0 bottom-0 pt-8 pb-2 px-3 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex items-end justify-between gap-2">
                        <div className="min-w-0">
                          <span className="inline-block px-1.5 py-0.5 rounded-[5px] bg-black/50 backdrop-blur-xs text-[12px] leading-none font-medium text-white/90 mb-1">
                            {card.modelBadge}
                          </span>
                          <p className="text-[14px] font-bold text-white truncate">
                            {card.title}
                          </p>
                        </div>
                        <span className="h-7 px-2.5 rounded-full bg-white/22 backdrop-blur-md border border-white/35 text-white text-[12px] font-semibold flex items-center justify-center shrink-0">
                          试一试
                        </span>
                      </div>
                    </div>
                    <p className="px-3 py-2 text-[12px] leading-relaxed text-[var(--ink-secondary)] line-clamp-2">
                      {card.desc}
                    </p>
                  </div>
                ))}
              </div>

              {/* Featured 2x2 Curated Templates (Click card -> Detail, Click 做同款 -> Load into Composer) */}
              <section aria-label="灵感同款" className="px-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                    灵感同款
                  </span>
                  <div className="flex items-center gap-1 -mr-2">
                    <button
                      type="button"
                      onClick={() => setShuffleStep((v) => v + 1)}
                      className="h-8 px-2.5 rounded-full flex items-center gap-1 text-[12px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)] press-scale"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>换一换</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/inspiration')}
                      className="h-8 px-2.5 rounded-full flex items-center gap-0.5 text-[12px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)] press-scale"
                    >
                      <span>全部</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {featuredFour.map((item, idx) => (
                    <article
                      key={`${item.id}-${shuffleStep}`}
                      style={{ animationDelay: `${idx * 40}ms` }}
                      className="group rounded-[18px] overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] flex flex-col anim-card-in"
                    >
                      <div className="relative aspect-[3/3.6] w-full overflow-hidden bg-[var(--bg-recessed)]">
                        <button
                          type="button"
                          onClick={() => navigate(`/inspiration/${item.id}`)}
                          className="block w-full h-full text-left"
                        >
                          <img
                            src={item.coverUrl}
                            alt={item.title}
                            loading="lazy"
                            className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleApplyFeaturedTemplate(item)
                          }}
                          className="absolute bottom-2 right-2 h-7 px-2.5 rounded-full bg-black/58 hover:bg-black/75 backdrop-blur-md border border-white/20 text-white text-[12px] font-semibold flex items-center press-scale"
                        >
                          做同款
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/inspiration/${item.id}`)}
                        className="px-2.5 py-2 bg-[var(--bg-surface)] text-left"
                      >
                        <p className="text-[13px] font-semibold text-[var(--ink-primary)] line-clamp-1">
                          {item.title}
                        </p>
                      </button>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          ) : (
            <div className="px-4 pt-4 pb-5 space-y-3.5">
              <div>
                <h1 className="text-[21px] leading-tight font-bold tracking-tight text-[var(--ink-primary)]">
                  不确定怎么描述画面？
                </h1>
                <p className="text-[13px] text-[var(--ink-secondary)] mt-1">
                  说说模糊想法或传张参考图，帮你打磨成可直接出图的方案
                </p>
              </div>

              <section
                aria-label="灵感方向"
                className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] divide-y divide-[var(--border-subtle)] overflow-hidden anim-card-in"
              >
                {assistantRows.map((row) => (
                  <button
                    key={row.title}
                    type="button"
                    onClick={() => handleQuickPrompt(row.prompt, true)}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-[var(--bg-canvas)]/70 active:bg-[var(--bg-recessed)]/70 transition-colors"
                  >
                    {row.thumbUrl ? (
                      <img
                        src={row.thumbUrl}
                        alt={row.title}
                        className="w-[48px] h-[48px] rounded-[12px] object-cover object-top bg-[var(--bg-recessed)] border border-[var(--border-subtle)] shrink-0"
                      />
                    ) : (
                      <div className="w-[48px] h-[48px] rounded-[12px] shimmer-develop border border-[var(--border-subtle)] shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-[var(--ink-primary)] truncate">
                        {row.title}
                      </p>
                      <p className="text-[12px] text-[var(--ink-muted)] mt-0.5 line-clamp-1">
                        {row.meta}
                      </p>
                    </div>
                    <span className="h-7 px-2.5 rounded-full bg-[var(--bg-recessed)] text-[12px] font-semibold text-[var(--ink-primary)] flex items-center justify-center shrink-0">
                      提问
                    </span>
                  </button>
                ))}
              </section>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {ASSISTANT_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => handleQuickPrompt(chip.draft)}
                    className="h-9 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] text-[12px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] whitespace-nowrap shrink-0 press-scale"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          )
        ) : (
          <div className="px-4 py-4 space-y-5">
            {messages.map((msg, msgIdx) =>
              msg.role === 'user' ? (
                <div
                  key={msg.id}
                  className="flex flex-col items-end gap-2 anim-card-in"
                >
                  {msg.refImages && msg.refImages.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      {msg.refImages.map((src, idx) => (
                        <button
                          key={`${src.slice(0, 20)}-${idx}`}
                          type="button"
                          onClick={() =>
                            setLightboxState({
                              images: msg.refImages!,
                              index: idx,
                            })
                          }
                          className="w-15 h-15 rounded-[13px] overflow-hidden border border-[var(--border-subtle)] shadow-[var(--shadow-card)] bg-[var(--bg-recessed)] press-scale"
                        >
                          <img
                            src={src}
                            alt={`参考图 ${idx + 1}`}
                            className="w-full h-full object-cover object-top"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                  <UserPromptBubble
                    text={msg.text}
                    onCopy={() => {
                      navigator.clipboard?.writeText(msg.text)
                      showToast('已复制描述')
                    }}
                  />
                </div>
              ) : (
                <div key={msg.id} className="space-y-3 anim-card-in">
                  {msg.text && renderFormattedAssistantText(msg.text)}

                  {msg.outputs && msg.outputs.length > 0 && (
                    <div
                      className={`grid gap-2.5 ${
                        msg.outputs.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                      }`}
                    >
                      {msg.outputs.map((out) => {
                        if (out.status === 'generating') {
                          return (
                            <GeneratingCard
                              key={out.id}
                              stageText={out.stageText}
                              progress={out.progress}
                              size={out.size}
                              onCancel={() => void cancelGenerationTask(msg.id)}
                            />
                          )
                        }

                        if (out.status === 'failed') {
                          return (
                            <div
                              key={out.id}
                              className="max-w-[270px] rounded-[18px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col items-start gap-2.5 shadow-[var(--shadow-card)]"
                            >
                              <p className="text-[13px] leading-relaxed text-[var(--ink-secondary)]">
                                {out.errorMessage || '画面显影中断，请重新尝试'}
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  void retryOutput(
                                    activeSession.id,
                                    msg.id,
                                    out.id,
                                  )
                                }
                                className="h-9 px-3.5 rounded-full bg-[var(--obsidian)] text-white text-[12px] font-semibold flex items-center gap-1.5 press-scale"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>重新生成</span>
                              </button>
                            </div>
                          )
                        }

                        const workId = out.workId || out.id
                        const saved = isSavedWork(out.workId)
                        const published = Boolean(out.publishedPostId)
                        const prevUserMsg =
                          msgIdx > 0 && messages[msgIdx - 1]?.role === 'user'
                            ? messages[msgIdx - 1]
                            : undefined
                        const refCount = prevUserMsg?.refImages?.length ?? (out.originalUrl ? 1 : 0)
                        // Comparison is only valid for single-reference tasks (never multi-reference synthesis)
                        const singleCompareUrl =
                          refCount === 1
                            ? out.originalUrl || prevUserMsg?.refImages?.[0]
                            : undefined
                        const batchReadyUrls = (msg.outputs || [])
                          .filter((item) => item.status === 'ready' && item.imageUrl)
                          .map((item) => item.imageUrl!)
                        const batchIdx = out.imageUrl
                          ? Math.max(0, batchReadyUrls.indexOf(out.imageUrl))
                          : 0

                        return (
                          <div
                            key={out.id}
                            className={`${
                              msg.outputs && msg.outputs.length === 1
                                ? 'w-fit max-w-[84%]'
                                : 'w-full'
                            } rounded-[18px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] overflow-hidden anim-photo-reveal`}
                          >
                            <div className="relative bg-[var(--bg-recessed)]">
                              <img
                                src={out.imageUrl}
                                alt={out.prompt || '生成作品'}
                                onClick={() => {
                                  if (!out.imageUrl) return
                                  setLightboxState({
                                    images:
                                      batchReadyUrls.length > 0
                                        ? batchReadyUrls
                                        : [out.imageUrl],
                                    index: batchIdx,
                                    compareOriginalUrl: singleCompareUrl,
                                    initialCompareMode: false,
                                    canEditResult: true,
                                  })
                                }}
                                className="w-auto max-w-full h-auto max-h-[380px] object-contain block mx-auto cursor-zoom-in"
                              />
                            </div>

                            {/* Action Bar: Continue Editing / Publish / Optional Compare / Download / Save / Retry */}
                            <div className="px-2.5 py-2 flex items-center justify-between gap-1.5 bg-[var(--bg-surface)]">
                              <div className="flex items-center gap-1">
                                {out.imageUrl && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      addRefImage(out.imageUrl!)
                                      showToast('已载入参考图槽，可输入修改意见')
                                    }}
                                    className="h-8 px-2.5 rounded-full bg-[var(--bg-recessed)] hover:bg-[var(--bg-pressed)] text-[12px] font-semibold text-[var(--ink-primary)] flex items-center gap-1 whitespace-nowrap press-scale"
                                  >
                                    <PenLine className="w-3 h-3" />
                                    <span>改图</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() =>
                                    openPublishSheet(
                                      buildWorkFromOutput(
                                        out,
                                        singleCompareUrl,
                                      ),
                                    )
                                  }
                                  className={`h-8 px-2.5 rounded-full text-[12px] font-semibold flex items-center gap-1 whitespace-nowrap press-scale ${
                                    published
                                      ? 'bg-[var(--status-success-soft)] text-[var(--status-success)]'
                                      : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                                  }`}
                                >
                                  <Share2 className="w-3 h-3" />
                                  <span>{published ? '已发' : '发广场'}</span>
                                </button>
                              </div>

                              <div className="flex items-center gap-0.5">
                                {singleCompareUrl && out.imageUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightboxState({
                                        images:
                                          batchReadyUrls.length > 0
                                            ? batchReadyUrls
                                            : [out.imageUrl!],
                                        index: batchIdx,
                                        compareOriginalUrl: singleCompareUrl,
                                        initialCompareMode: true,
                                        canEditResult: true,
                                      })
                                    }
                                    aria-label="对比参考原图"
                                    title="对比参考原图"
                                    className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)] hover:text-[var(--ink-primary)] press-scale"
                                  >
                                    <Columns2 className="w-4 h-4" />
                                  </button>
                                )}
                                {out.imageUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDownloadImage(out.imageUrl!, workId)
                                    }
                                    aria-label="保存原图"
                                    className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)] hover:text-[var(--ink-primary)] press-scale"
                                  >
                                    <Download className="w-4 h-4" />
                                  </button>
                                )}
                                {!saved && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void saveWorkManually(
                                        buildWorkFromOutput(
                                          out,
                                          singleCompareUrl,
                                        ),
                                      )
                                    }
                                    aria-label="存至作品集"
                                    className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)] press-scale"
                                  >
                                    {saved ? (
                                      <Check className="w-4 h-4" />
                                    ) : (
                                      <Bookmark className="w-4 h-4" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    void retryOutput(
                                      activeSession.id,
                                      msg.id,
                                      out.id,
                                    )
                                  }
                                  aria-label="重新生成一张"
                                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)] hover:text-[var(--ink-primary)] press-scale"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {msg.recipes && msg.recipes.length > 0 && (
                    <div className="space-y-2.5">
                      {msg.recipes.map((rcp) => (
                        <div
                          key={rcp.id}
                          className="rounded-[18px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] p-3.5 space-y-2.5 anim-card-in"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--border-subtle)] text-[var(--ink-primary)] text-[12px] font-semibold">
                              {rcp.badge}
                            </span>
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[12px] text-[var(--ink-muted)] truncate">
                                {rcp.title}
                              </span>
                              <button
                                type="button"
                                aria-label="复制方案提示词"
                                onClick={() => {
                                  navigator.clipboard?.writeText(rcp.prompt)
                                  showToast('已复制提示词')
                                }}
                                className="w-7 h-7 rounded-full hover:bg-[var(--bg-recessed)] flex items-center justify-center text-[var(--ink-secondary)] shrink-0"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-[13px] leading-relaxed text-[var(--ink-primary)]">
                            {rcp.prompt}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              applyRecipeToImage(rcp.prompt, msg.refImages)
                            }
                            className="w-full h-10 rounded-[12px] bg-[var(--obsidian)] text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 press-scale"
                          >
                            <Sparkles className="w-4 h-4 text-[#E6C57B]" />
                            <span>一键带入画图</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Live Shimmering Recipe Skeleton while LLM is writing <recipe> */}
                  {generatingRecipeMessageId === msg.id && (
                    <div className="rounded-[18px] shimmer-develop border border-[var(--border-subtle)] p-3.5 flex items-center justify-between gap-2 anim-card-in">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[var(--ink-primary)] animate-pulse" />
                        <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                          正在整理可直接出图的配方卡片…
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ),
            )}
          </div>
        )}
      </div>

      {/* Scroll To Latest Floating Pill */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={() => scrollToLatest(true)}
          className="absolute bottom-[164px] right-4 z-20 h-9 px-3 rounded-full glass-surface border border-[var(--border-subtle)] shadow-[var(--shadow-float)] text-[12px] font-semibold text-[var(--ink-primary)] flex items-center gap-1 anim-pop-up press-scale"
        >
          <ArrowDown className="w-3.5 h-3.5" />
          <span>回到底部</span>
        </button>
      )}

      {/* Compact Composer Dock */}
      <ComposerDock mode={mode} />

      <TabBar />

      <ImageLightbox
        open={Boolean(lightboxState)}
        images={lightboxState?.images || []}
        initialIndex={lightboxState?.index || 0}
        compareOriginalUrl={lightboxState?.compareOriginalUrl}
        initialCompareMode={lightboxState?.initialCompareMode}
        alt="高清成片预览"
        onClose={() => setLightboxState(null)}
        secondaryLabel={lightboxState?.canEditResult ? '继续改图' : undefined}
        onSecondaryAction={
          lightboxState?.canEditResult
            ? (currentUrl) => {
                addRefImage(currentUrl)
                showToast('已载入参考图槽，可输入修改意见')
              }
            : undefined
        }
      />
    </div>
  )
}

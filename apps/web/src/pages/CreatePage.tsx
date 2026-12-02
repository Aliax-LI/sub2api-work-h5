import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowDown,
  ArrowRight,
  Bookmark,
  Camera,
  Check,
  Columns2,
  History,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  SquarePen,
  X,
} from 'lucide-react'
import type { InspirationItem, SessionKind, WorkItem } from '@guangxia/shared'
import { useAppStore } from '../stores/useAppStore'
import { SegmentedControl } from '../components/SegmentedControl'
import { ComposerDock } from '../components/ComposerDock'
import { TabBar } from '../components/TabBar'

const QUICK_STARTERS: Array<{ label: string; prompt: string }> = [
  {
    label: '传图精修',
    prompt: '保留人物真实五官与穿搭细节，优化自然窗光肤质与通透色彩，柔化杂乱背景。',
  },
  {
    label: '胶片人像',
    prompt: '午后咖啡馆窗边自然光人像，柯达 35mm 胶片轻微颗粒，暖金色逆光发丝与柔和散景。',
  },
  {
    label: '商业棚拍',
    prompt: '极简轻奢玻璃香水商业棚拍，柔光箱立体高光，浅灰微水泥台面与干净投影。',
  },
]

const ASSISTANT_CARDS: Array<{
  tag: string
  title: string
  desc: string
  prompt: string
}> = [
  {
    tag: '调色改图',
    title: '日常咖啡馆变电影感',
    desc: '提炼王家卫/胶片光影描述',
    prompt: '我想把一张日常咖啡馆抓拍照改成更有电影感的胶片色调，帮我写几组画面描述。',
  },
  {
    tag: '自然光人像',
    title: '海边日落逆光人像',
    desc: '兼顾发丝金边与肤色通透',
    prompt: '海边日落逆光人像，想要暖金色发丝光和 35mm 柯达胶片颗粒，怎么描述更出片？',
  },
  {
    tag: '商业静物',
    title: '极简木质调香水棚拍',
    desc: '光影层次与材质细节控光',
    prompt: '帮我设计一套极简木质调香水瓶商业棚拍的构图、台面材质和布光描述。',
  },
  {
    tag: '创意海报',
    title: '周末市集主视觉海报',
    desc: '留白排版与温暖插画氛围',
    prompt: '我想生成一张春季咖啡烘焙市集的复古质感竖版主视觉图，给我 2 套风格方向。',
  },
]

export function CreatePage() {
  const navigate = useNavigate()
  const {
    sessions,
    activeSessionId,
    switchMode,
    createSession,
    setDrawerOpen,
    setDraft,
    sendPrompt,
    useTemplateForCreation,
    applyRecipeToImage,
    retryOutput,
    openPublishSheet,
    saveWorkManually,
    inspirationItems,
    works,
    user,
  } = useAppStore()

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) || sessions[0]
  const mode: SessionKind = activeSession?.kind || 'image'
  const messages = activeSession?.messages || []

  const [shuffleStep, setShuffleStep] = useState(0)
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)
  const [showScrollBottom, setShowScrollBottom] = useState(false)

  const scrollRef = useRef<HTMLDivElement | null>(null)

  const featuredFour = useMemo<InspirationItem[]>(() => {
    const templates = inspirationItems.filter((i) => i.source === 'template')
    if (templates.length <= 4) return templates
    const start = (shuffleStep * 4) % templates.length
    const list: InspirationItem[] = []
    for (let i = 0; i < 4; i++) {
      list.push(templates[(start + i) % templates.length])
    }
    return list
  }, [inspirationItems, shuffleStep])

  const scrollToLatest = (smooth = true) => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    })
  }

  useEffect(() => {
    scrollToLatest(false)
  }, [activeSessionId, messages.length])

  const handleScroll = () => {
    const el = scrollRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    setShowScrollBottom(distanceFromBottom > 140 && messages.length > 0)
  }

  const handleQuickPrompt = (prompt: string, autoSend = false) => {
    setDraft(prompt)
    if (autoSend) {
      window.setTimeout(() => {
        sendPrompt()
      }, 20)
    }
  }

  const isSavedWork = (workId?: string) =>
    Boolean(workId && works.some((w) => w.id === workId))

  const buildWorkFromOutput = (o: {
    id: string
    workId?: string
    imageUrl?: string
    originalUrl?: string
    prompt?: string
    model?: string
    size?: string
    publishedPostId?: string | null
  }): WorkItem => ({
    id: o.workId || o.id,
    imageUrl: o.imageUrl || '',
    thumbUrl: o.imageUrl || '',
    originalUrl: o.originalUrl,
    prompt: o.prompt || 'AI 影像创作',
    model: o.model || 'gpt-image-2.5',
    size: o.size || '3:4',
    aspectRatio: 1.25,
    publishedPostId: o.publishedPostId ?? null,
    createdAt: '刚刚',
  })

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)] relative">
      {/* Floating Translucent Glass Header */}
      <header className="shrink-0 z-20 glass-bar border-b border-[var(--border-subtle)] px-3 h-14 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="历史会话"
          className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--ink-primary)] hover:bg-[var(--bg-recessed)] press-scale"
        >
          <History className="w-5 h-5" />
        </button>

        <SegmentedControl
          ariaLabel="创作模式切换"
          size="sm"
          value={mode}
          onChange={switchMode}
          options={[
            { value: 'image', label: '画图', dot: true },
            { value: 'assistant', label: '助手' },
          ]}
        />

        <button
          type="button"
          onClick={() => createSession(mode)}
          aria-label="新建会话"
          className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--ink-primary)] hover:bg-[var(--bg-recessed)] press-scale"
        >
          <SquarePen className="w-5 h-5" />
        </button>
      </header>

      {/* Scrollable Workspace / Thread */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto no-scrollbar relative"
      >
        {messages.length === 0 ? (
          mode === 'image' ? (
            <div className="px-4 pt-4 pb-5 space-y-4">
              {!user.boundGroupAllowsImage && (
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
              )}

              <div>
                <h1 className="text-[22px] leading-tight font-bold tracking-tight text-[var(--ink-primary)]">
                  今天想拍什么画面？
                </h1>
                <p className="text-[13px] text-[var(--ink-secondary)] mt-1">
                  选一个同款直接开拍，或点击左下角上传你的照片
                </p>
              </div>

              {/* 3 Quick-Start Capsules */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {QUICK_STARTERS.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => handleQuickPrompt(q.prompt)}
                    className="h-10 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] text-[13px] font-semibold text-[var(--ink-primary)] whitespace-nowrap shrink-0 flex items-center gap-1.5 press-scale"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span>{q.label}</span>
                  </button>
                ))}
              </div>

              {/* Featured 2x2 Showcase */}
              <section aria-label="精选同款">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                    精选同款
                  </span>
                  <button
                    type="button"
                    onClick={() => setShuffleStep((v) => v + 1)}
                    className="h-10 px-3 -mr-2 rounded-full flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)] press-scale"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>换一批</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {featuredFour.map((item, idx) => (
                    <button
                      key={`${item.id}-${shuffleStep}`}
                      type="button"
                      onClick={() => useTemplateForCreation(item)}
                      style={{ animationDelay: `${idx * 45}ms` }}
                      className="group rounded-[18px] overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] text-left flex flex-col press-scale anim-card-in"
                    >
                      <div className="relative aspect-[4/3.5] w-full overflow-hidden bg-[var(--bg-recessed)]">
                        <img
                          src={item.coverUrl}
                          alt={item.title}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        {item.requiresImage && (
                          <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-[rgba(20,21,26,0.72)] backdrop-blur-md text-white text-[12px] font-medium flex items-center gap-1">
                            <Camera className="w-3 h-3" />
                            <span>可传图</span>
                          </span>
                        )}
                      </div>
                      <div className="px-2.5 py-2 bg-[var(--bg-surface)]">
                        <p className="text-[13px] font-semibold text-[var(--ink-primary)] line-clamp-1">
                          {item.title}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/inspiration')}
                  className="mt-3 w-full h-11 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] flex items-center justify-center gap-1.5 text-[13px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] press-scale"
                >
                  <span>探索灵感广场更多风格</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </section>
            </div>
          ) : (
            <div className="px-4 pt-5 pb-5 space-y-4">
              <div>
                <h1 className="text-[22px] leading-tight font-bold tracking-tight text-[var(--ink-primary)]">
                  聊聊画面想法
                </h1>
                <p className="text-[13px] text-[var(--ink-secondary)] mt-1">
                  说说场景或参考需求，助手会整理出能直接出图的画面方案
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {ASSISTANT_CARDS.map((card, idx) => (
                  <button
                    key={card.title}
                    type="button"
                    onClick={() => handleQuickPrompt(card.prompt, true)}
                    style={{ animationDelay: `${idx * 45}ms` }}
                    className="rounded-[18px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] p-3.5 text-left flex flex-col justify-between gap-2.5 min-h-[116px] press-scale anim-card-in"
                  >
                    <div>
                      <span className="inline-block px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-[12px] font-semibold">
                        {card.tag}
                      </span>
                      <p className="text-[14px] font-semibold text-[var(--ink-primary)] mt-2 leading-snug">
                        {card.title}
                      </p>
                      <p className="text-[12px] text-[var(--ink-muted)] mt-1 line-clamp-2">
                        {card.desc}
                      </p>
                    </div>
                    <div className="flex items-center justify-end text-[var(--ink-secondary)]">
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )
        ) : (
          <div className="px-4 py-4 space-y-5">
            {messages.map((msg) =>
              msg.role === 'user' ? (
                <div key={msg.id} className="flex flex-col items-end gap-2 anim-card-in">
                  {msg.refImages && msg.refImages.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      {msg.refImages.map((src, idx) => (
                        <button
                          key={`${src.slice(0, 20)}-${idx}`}
                          type="button"
                          onClick={() => setLightboxUrl(src)}
                          className="w-16 h-16 rounded-[14px] overflow-hidden border border-[var(--border-subtle)] shadow-[var(--shadow-card)] bg-[var(--bg-recessed)] press-scale"
                        >
                          <img
                            src={src}
                            alt={`参考图 ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="max-w-[84%] px-4 py-2.5 rounded-[20px] rounded-br-[6px] bg-[var(--obsidian)] text-white text-[14px] leading-relaxed shadow-[var(--shadow-card)]">
                    {msg.text}
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="space-y-3 anim-card-in">
                  {msg.text && (
                    <p className="text-[14px] leading-relaxed text-[var(--ink-primary)]">
                      {msg.text}
                    </p>
                  )}

                  {/* Generated Images */}
                  {msg.outputs && msg.outputs.length > 0 && (
                    <div
                      className={`grid gap-2.5 ${
                        msg.outputs.length === 1 ? 'grid-cols-1 max-w-[88%]' : 'grid-cols-2'
                      }`}
                    >
                      {msg.outputs.map((out) => {
                        if (out.status === 'generating') {
                          return (
                            <div
                              key={out.id}
                              className="aspect-[3/4] rounded-[18px] shimmer-develop border border-[var(--border-subtle)] p-3.5 flex flex-col justify-between"
                            >
                              <div className="flex items-center justify-between">
                                <span className="px-2 py-0.5 rounded-full bg-white/80 text-[12px] font-semibold text-[var(--ink-primary)]">
                                  {out.stageText || '显影中…'}
                                </span>
                                <span className="text-[12px] font-semibold font-mono-num text-[var(--ink-secondary)]">
                                  {out.progress ?? 30}%
                                </span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-white/75 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-300 ease-[var(--ease-out-expo)]"
                                  style={{ width: `${out.progress ?? 30}%` }}
                                />
                              </div>
                            </div>
                          )
                        }

                        if (out.status === 'failed') {
                          return (
                            <div
                              key={out.id}
                              className="aspect-[3/4] rounded-[18px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col items-center justify-center text-center gap-2.5"
                            >
                              <p className="text-[13px] font-medium text-[var(--ink-secondary)]">
                                {out.errorMessage || '画面显影中断'}
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  retryOutput(activeSession.id, msg.id, out.id)
                                }
                                className="h-10 px-4 rounded-full bg-[var(--obsidian)] text-white text-[12px] font-semibold flex items-center gap-1.5 press-scale"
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

                        return (
                          <div
                            key={out.id}
                            className="rounded-[18px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] overflow-hidden anim-photo-reveal"
                          >
                            <div className="relative aspect-[3/4] bg-[var(--bg-recessed)]">
                              <img
                                src={out.imageUrl}
                                alt={out.prompt || '生成作品'}
                                onClick={() => {
                                  if (out.originalUrl) {
                                    navigate(`/compare/${workId}`)
                                  } else if (out.imageUrl) {
                                    setLightboxUrl(out.imageUrl)
                                  }
                                }}
                                className="w-full h-full object-cover cursor-pointer"
                              />
                              {out.originalUrl && (
                                <button
                                  type="button"
                                  onClick={() => navigate(`/compare/${workId}`)}
                                  className="absolute top-2.5 left-2.5 h-8 px-2.5 rounded-full bg-black/55 backdrop-blur-md text-white text-[12px] font-medium flex items-center gap-1 press-scale"
                                >
                                  <Columns2 className="w-3.5 h-3.5" />
                                  <span>对比原图</span>
                                </button>
                              )}
                            </div>

                            <div className="px-2.5 py-2 flex items-center justify-between gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  openPublishSheet(buildWorkFromOutput(out))
                                }
                                className={`h-9 px-2.5 rounded-full text-[12px] font-semibold flex items-center gap-1 whitespace-nowrap press-scale ${
                                  published
                                    ? 'bg-[var(--status-success-soft)] text-[var(--status-success)]'
                                    : 'bg-[var(--bg-recessed)] text-[var(--ink-primary)]'
                                }`}
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                <span>{published ? '已发布' : '发广场'}</span>
                              </button>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    saveWorkManually(buildWorkFromOutput(out))
                                  }
                                  aria-label={saved ? '已存至作品集' : '存至作品集'}
                                  className={`w-9 h-9 rounded-full flex items-center justify-center press-scale ${
                                    saved
                                      ? 'text-[var(--accent-ink)] bg-[var(--accent-soft)]'
                                      : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)]'
                                  }`}
                                >
                                  {saved ? (
                                    <Check className="w-4 h-4" />
                                  ) : (
                                    <Bookmark className="w-4 h-4" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    retryOutput(activeSession.id, msg.id, out.id)
                                  }
                                  aria-label="再画一张"
                                  className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)] press-scale"
                                >
                                  <RotateCcw className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* Assistant Recipe Cards */}
                  {msg.recipes && msg.recipes.length > 0 && (
                    <div className="space-y-2.5">
                      {msg.recipes.map((rcp) => (
                        <div
                          key={rcp.id}
                          className="rounded-[18px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] p-3.5 space-y-2.5 anim-card-in"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-[12px] font-semibold">
                              {rcp.badge}
                            </span>
                            <span className="text-[12px] text-[var(--ink-muted)] truncate">
                              {rcp.title}
                            </span>
                          </div>
                          <p className="text-[13px] leading-relaxed text-[var(--ink-primary)]">
                            {rcp.prompt}
                          </p>
                          <button
                            type="button"
                            onClick={() => applyRecipeToImage(rcp.prompt, msg.refImages)}
                            className="w-full h-11 rounded-[12px] bg-[var(--obsidian)] text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 press-scale"
                          >
                            <Sparkles className="w-4 h-4 text-[#FF8C75]" />
                            <span>一键带入画图</span>
                          </button>
                        </div>
                      ))}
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
          className="absolute bottom-[168px] right-4 z-20 h-10 px-3.5 rounded-full glass-surface border border-[var(--border-subtle)] shadow-[var(--shadow-float)] text-[12px] font-semibold text-[var(--ink-primary)] flex items-center gap-1 anim-pop-up press-scale"
        >
          <ArrowDown className="w-3.5 h-3.5" />
          <span>回到底部</span>
        </button>
      )}

      {/* Floating Two-Tier Composer Dock */}
      <ComposerDock mode={mode} />

      <TabBar />

      {/* Quick Lightbox for Single Photo */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4 anim-scrim-in"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="关闭大图"
            className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="高清大图"
            className="max-w-full max-h-[82dvh] rounded-[16px] object-contain anim-photo-reveal"
          />
        </div>
      )}
    </div>
  )
}

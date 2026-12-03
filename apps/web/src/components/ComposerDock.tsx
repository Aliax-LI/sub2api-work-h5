import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  Box,
  Camera,
  Check,
  ImagePlus,
  Layers,
  Loader2,
  Mic,
  Plus,
  Ratio,
  Sparkles,
  Square,
  X,
} from 'lucide-react'
import {
  ASPECT_RATIOS,
  IMAGE_COUNTS,
  IMAGE_QUALITIES,
  type AspectRatioId,
  type SessionKind,
} from '@guangxia/shared'
import { useAppStore } from '../stores/useAppStore'

interface ComposerDockProps {
  mode: SessionKind
}

type ActivePopover = null | 'photo' | 'model' | 'chatModel' | 'ratio' | 'count'

const IMG2IMG_INTENTS = [
  '复古胶片感',
  '电影侧逆光',
  '商业棚拍光',
  '柔化杂乱背景',
] as const

const RATIO_ICON_SPEC: Record<AspectRatioId, { w: number; h: number }> = {
  auto: { w: 14, h: 14 },
  '1:1': { w: 13, h: 13 },
  '3:4': { w: 11, h: 15 },
  '4:3': { w: 15, h: 11 },
  '9:16': { w: 9, h: 16 },
  '16:9': { w: 16, h: 9 },
}

function getModelMeta(modelId: string): {
  shortLabel: string
  label: string
  badge: string
  desc: string
} {
  const normalized = modelId.toLowerCase()
  if (normalized === 'gpt-image-2.6-sunburst') {
    return {
      shortLabel: 'Image 2.6S',
      label: 'Image 2.6 Sunburst',
      badge: '高光旗舰',
      desc: '自然逆光、暖调氛围与肤质细节表现突出',
    }
  }
  if (normalized === 'gpt-image-2.6-flare') {
    return {
      shortLabel: 'Image 2.6F',
      label: 'Image 2.6 Flare',
      badge: '光影旗舰',
      desc: '电影感眩光、戏剧对比度与立体商业布光',
    }
  }
  if (normalized === 'gpt-image-2.5') {
    return {
      shortLabel: 'Image 2.5',
      label: 'Image 2.5',
      badge: '经典主力',
      desc: '构图稳健，兼顾真实纹理与中文字体渲染',
    }
  }
  if (normalized === 'gpt-image-2.5-sunburst') {
    return {
      shortLabel: 'Image 2.5S',
      label: 'Image 2.5 Sunburst',
      badge: '通透光感',
      desc: '清透日系色调与柔和环境漫反射',
    }
  }
  if (normalized === 'gpt-image-2.5-flare') {
    return {
      shortLabel: 'Image 2.5F',
      label: 'Image 2.5 Flare',
      badge: '胶片氛围',
      desc: '强化镜头光斑与复古胶片颗粒层次',
    }
  }
  if (normalized === 'gpt-image-2') {
    return {
      shortLabel: 'Image 2.0',
      label: 'Image 2.0',
      badge: '均衡',
      desc: '适合商业静物、空间与插画海报构图',
    }
  }
  if (normalized === 'gpt-image-1') {
    return {
      shortLabel: 'Image 1.0',
      label: 'Image 1.0',
      badge: '轻量',
      desc: '快速验证构图想法与风格草图',
    }
  }
  const clean = modelId.replace(/^gpt-image-?/i, 'Image ')
  return {
    shortLabel: clean.length > 12 ? clean.slice(0, 11) : clean,
    label: clean,
    badge: '可用',
    desc: '支持高质量文生图与参考图创作',
  }
}

const QUALITY_SHORT_LABEL: Record<string, string> = {
  auto: '智能',
  low: '1K',
  medium: '1.5K',
  high: '2K',
}

export function ComposerDock({ mode }: ComposerDockProps) {
  const {
    draft,
    setDraft,
    refImages,
    addRefImage,
    uploadRefFiles,
    uploadingRef,
    removeRefImage,
    activeRecipe,
    setActiveRecipe,
    imageModel,
    chatModel,
    ratio,
    count,
    quality,
    setImageParams,
    availableImageModels,
    availableChatModels,
    works,
    inspirationItems,
    user,
    assistantStreaming,
    photoPickerTrigger,
    showToast,
    sendPrompt,
  } = useAppStore()

  const [focused, setFocused] = useState(false)
  const [openPopover, setOpenPopover] = useState<ActivePopover>(null)
  const [voiceActive, setVoiceActive] = useState(false)

  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const albumInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const lastTriggerRef = useRef(photoPickerTrigger)

  useEffect(() => {
    if (photoPickerTrigger > lastTriggerRef.current) {
      lastTriggerRef.current = photoPickerTrigger
      setOpenPopover('photo')
    }
  }, [photoPickerTrigger])

  const quickGallery = useMemo(() => {
    const urls: Array<{ id: string; url: string; label: string }> = []
    const seen = new Set<string>()
    for (const w of works) {
      if (w.thumbUrl && !seen.has(w.thumbUrl)) {
        seen.add(w.thumbUrl)
        urls.push({ id: w.id, url: w.thumbUrl, label: '我的作品' })
      }
      if (urls.length >= 3) break
    }
    for (const item of inspirationItems) {
      if (item.coverUrl && !seen.has(item.coverUrl)) {
        seen.add(item.coverUrl)
        urls.push({ id: item.id, url: item.coverUrl, label: item.title })
      }
      if (urls.length >= 6) break
    }
    return urls
  }, [works, inspirationItems])

  // Compact height when unfocused (<= 66px, ~3 lines); smooth expand up to 112px when editing
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const maxPx = focused ? 112 : 66
    el.style.height = `${Math.min(maxPx, Math.max(46, el.scrollHeight))}px`
  }, [draft, focused, voiceActive])

  useEffect(() => {
    if (!openPopover) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPopover(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openPopover])

  const hasContent = Boolean(
    draft.trim() || refImages.length > 0 || (mode === 'image' && activeRecipe),
  )
  const isImageBlocked = mode === 'image' && !user.boundGroupAllowsImage
  const isBusy = mode === 'assistant' && assistantStreaming
  const modelMeta = getModelMeta(imageModel)
  const ratioLabel = ratio === 'auto' ? '智能' : ratio
  const qualityBadge = QUALITY_SHORT_LABEL[quality] || '2K'
  const currentPixelText =
    ASPECT_RATIOS.find((r) => r.id === ratio)?.sizeValue || 'auto'

  const placeholder =
    mode === 'assistant'
      ? '输入画面想法或上传参考图，帮你打磨出图方案…'
      : refImages.length > 0
        ? '描述想怎么改这张参考图，如：换成胶片逆光…'
        : '上传参考图或描述你想生成的画面…'

  const togglePopover = (target: Exclude<ActivePopover, null>) => {
    setOpenPopover((prev) => (prev === target ? null : target))
  }

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    void uploadRefFiles(files)
    setOpenPopover(null)
  }

  const handleFinishVoice = () => {
    setVoiceActive(false)
    const sampleSpoken =
      mode === 'image'
        ? '午后咖啡馆窗边自然光人像，柯达 35mm 胶片柔和颗粒'
        : '帮我设计两组街头雨夜电影感人像的出图描述'
    setDraft(draft.trim() ? `${draft.trim()}，${sampleSpoken}` : sampleSpoken)
    showToast('已填入语音描述', 'success')
  }

  const handleQuickIntent = (intent: string) => {
    const next = draft.trim()
      ? `${draft.trim()}，${intent}`
      : `${intent}处理，保留人物原有五官与细节`
    setDraft(next)
    textareaRef.current?.focus()
  }

  const needsPhotoHint = Boolean(
    mode === 'image' && activeRecipe?.requiresImage && refImages.length === 0,
  )
  const showModifierChips = Boolean(
    mode === 'image' &&
      refImages.length > 0 &&
      !activeRecipe &&
      draft.trim().length < 36,
  )

  return (
    <div className="relative z-30 shrink-0 px-3 pt-1 pb-2">
      {openPopover && (
        <div
          aria-hidden="true"
          onClick={() => setOpenPopover(null)}
          className="fixed inset-0 z-20 bg-[rgba(18,18,18,0.16)] anim-scrim-in"
        />
      )}

      {/* 1. Photo Source Popover */}
      {openPopover === 'photo' && (
        <div className="relative z-30 mb-2 rounded-[22px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] p-3.5 anim-pop-up">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
              {needsPhotoHint
                ? '选择一张参考人像或原图制作同款'
                : '上传参考图（最多 4 张）'}
            </span>
            <span className="text-[12px] text-[var(--ink-muted)] font-mono-num">
              {refImages.length}/4
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 mb-3">
            <button
              type="button"
              onClick={() => albumInputRef.current?.click()}
              className="h-11 rounded-[14px] bg-[var(--obsidian)] text-white px-3 flex items-center justify-center gap-2 text-[13px] font-semibold press-scale"
            >
              <ImagePlus className="w-4 h-4" />
              <span>从相册选择</span>
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="h-11 rounded-[14px] bg-[var(--bg-recessed)] hover:bg-[var(--bg-pressed)] px-3 flex items-center justify-center gap-2 text-[13px] font-semibold text-[var(--ink-primary)] press-scale"
            >
              <Camera className="w-4 h-4 text-[var(--ink-primary)]" />
              <span>相机实拍</span>
            </button>
          </div>

          {quickGallery.length > 0 && (
            <div>
              <p className="text-[12px] font-medium text-[var(--ink-muted)] mb-2">
                快速选用近期图片
              </p>
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {quickGallery.map((item) => {
                  const selected = refImages.includes(item.url)
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        addRefImage(item.url)
                        setOpenPopover(null)
                      }}
                      className={`relative shrink-0 w-14 h-14 rounded-[12px] overflow-hidden border transition-all press-scale ${
                        selected
                          ? 'border-[var(--obsidian)] ring-2 ring-[rgba(18,18,18,0.18)]'
                          : 'border-[var(--border-subtle)]'
                      }`}
                    >
                      <img
                        src={item.url}
                        alt={item.label}
                        className="w-full h-full object-cover object-top"
                      />
                      {selected && (
                        <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[var(--obsidian)] text-white flex items-center justify-center">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Model Selector Popover */}
      {openPopover === 'model' && mode === 'image' && (
        <div className="relative z-30 mb-2 rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] p-2 max-h-[300px] overflow-y-auto no-scrollbar anim-pop-up">
          <p className="px-3 pt-1.5 pb-1 text-[12px] font-medium text-[var(--ink-muted)]">
            选择生图模型
          </p>
          <div className="space-y-1">
            {availableImageModels.map((m) => {
              const active = imageModel === m
              const meta = getModelMeta(m)
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setImageParams({ imageModel: m })
                    setOpenPopover(null)
                  }}
                  className={`w-full px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-3 text-left transition-colors press-scale ${
                    active
                      ? 'bg-[var(--bg-recessed)]'
                      : 'hover:bg-[var(--bg-canvas)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-[var(--obsidian)] text-white'
                          : 'bg-[var(--bg-recessed)] text-[var(--ink-primary)]'
                      }`}
                    >
                      <Box className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[14px] font-semibold text-[var(--ink-primary)] truncate">
                          {meta.label}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-[6px] bg-white border border-[var(--border-subtle)] text-[12px] leading-none font-medium text-[var(--ink-secondary)] shrink-0">
                          {meta.badge}
                        </span>
                      </div>
                      <p className="text-[12px] text-[var(--ink-muted)] mt-0.5 truncate">
                        {meta.desc}
                      </p>
                    </div>
                  </div>
                  {active && (
                    <Check className="w-4 h-4 text-[var(--ink-primary)] shrink-0" />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* 2b. Chat Model Selector Popover (Assistant Mode) */}
      {openPopover === 'chatModel' && mode === 'assistant' && (
        <div className="relative z-30 mb-2 rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] p-2 max-h-[280px] overflow-y-auto no-scrollbar anim-pop-up">
          <p className="px-3 pt-1.5 pb-1 text-[12px] font-medium text-[var(--ink-muted)]">
            选择对话模型
          </p>
          <div className="space-y-1">
            {availableChatModels.map((m) => {
              const active = (chatModel || 'auto') === m
              const isAuto = m === 'auto'
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setImageParams({ chatModel: m })
                    setOpenPopover(null)
                  }}
                  className={`w-full px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-3 text-left transition-colors press-scale ${
                    active
                      ? 'bg-[var(--bg-recessed)]'
                      : 'hover:bg-[var(--bg-canvas)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-[var(--obsidian)] text-white'
                          : 'bg-[var(--bg-recessed)] text-[var(--ink-primary)]'
                      }`}
                    >
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[14px] font-semibold text-[var(--ink-primary)] truncate">
                        {isAuto ? '自动路由' : m}
                      </span>
                      <p className="text-[12px] text-[var(--ink-muted)] truncate">
                        {isAuto ? '根据当前创作线路自动匹配最优对话模型' : '使用指定模型进行构思与提示词生成'}
                      </p>
                    </div>
                  </div>
                  {active && (
                    <Check className="w-4 h-4 text-[var(--ink-primary)] shrink-0" />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* 3. Aspect Ratio & Resolution Popover */}
      {openPopover === 'ratio' && mode === 'image' && (
        <div className="relative z-30 mb-2 rounded-[22px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] p-3.5 space-y-3.5 anim-pop-up">
          <div>
            <div className="flex items-center justify-between mb-2 px-0.5">
              <span className="text-[12px] font-semibold text-[var(--ink-secondary)]">
                画面比例
              </span>
              <span className="text-[12px] text-[var(--ink-muted)] font-mono-num">
                {currentPixelText === 'auto'
                  ? '自适应构图'
                  : `${currentPixelText.replace('x', ' × ')} PX`}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1 p-1 rounded-[16px] bg-[var(--bg-recessed)]">
              {ASPECT_RATIOS.map((r) => {
                const active = ratio === r.id
                const dim = RATIO_ICON_SPEC[r.id]
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setImageParams({ ratio: r.id })}
                    className={`py-2 rounded-[12px] flex flex-col items-center justify-center gap-1.5 transition-all press-scale ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-card)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <span className="h-4 flex items-center justify-center">
                      <span
                        aria-hidden="true"
                        className={`inline-block rounded-[2.5px] border-[1.5px] ${
                          active
                            ? 'border-[var(--ink-primary)]'
                            : 'border-[var(--ink-muted)]'
                        } ${r.id === 'auto' ? 'border-dashed' : ''}`}
                        style={{ width: `${dim.w}px`, height: `${dim.h}px` }}
                      />
                    </span>
                    <span className="text-[12px] font-semibold font-mono-num leading-none whitespace-nowrap">
                      {r.id === 'auto' ? '智能' : r.label}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <p className="text-[12px] font-semibold text-[var(--ink-secondary)] mb-2 px-0.5">
              清晰度
            </p>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-[14px] bg-[var(--bg-recessed)]">
              {IMAGE_QUALITIES.map((q) => {
                const active = quality === q.id
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setImageParams({ quality: q.id })}
                    className={`h-9 rounded-[10px] text-[12px] font-semibold whitespace-nowrap transition-all press-scale ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-card)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {q.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* 4. Compact Count Selector Popover */}
      {openPopover === 'count' && mode === 'image' && (
        <div className="relative z-30 mb-2 rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] p-3 anim-pop-up">
          <p className="text-[12px] font-semibold text-[var(--ink-secondary)] mb-2 px-0.5">
            每次生成数量
          </p>
          <div className="grid grid-cols-4 gap-1.5 p-1 rounded-[14px] bg-[var(--bg-recessed)]">
            {IMAGE_COUNTS.map((c) => {
              const active = count === c
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setImageParams({ count: c })
                    setOpenPopover(null)
                  }}
                  className={`h-10 rounded-[10px] text-[13px] font-semibold font-mono-num transition-all press-scale ${
                    active
                      ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-card)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {c} 张
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Main Compact Composer Card */}
      <div
        className={`relative z-30 rounded-[22px] bg-[var(--bg-surface)] border transition-all duration-200 ease-[var(--ease-out-expo)] ${
          focused
            ? 'border-[rgba(18,18,18,0.24)] shadow-[var(--shadow-composer-focus)]'
            : 'border-[var(--border-subtle)] shadow-[var(--shadow-composer)]'
        }`}
      >
        {/* Compact Header Strip: Active Recipe Badge OR Clear Long Prompt */}
        {((activeRecipe && mode === 'image') || draft.length > 32) && (
          <div className="px-3.5 pt-2 flex items-center justify-between gap-2">
            {activeRecipe && mode === 'image' ? (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--border-subtle)] min-w-0 max-w-[68%]">
                <Sparkles className="w-3 h-3 text-[var(--ink-primary)] shrink-0" />
                <span className="text-[12px] font-medium text-[var(--ink-primary)] truncate">
                  {activeRecipe.title}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveRecipe(null)}
                  aria-label="移除同款标签"
                  className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <span className="text-[12px] text-[var(--ink-muted)] font-mono-num">
                {draft.length} 字
              </span>
            )}

            <div className="flex items-center gap-2.5 shrink-0">
              {needsPhotoHint && (
                <button
                  type="button"
                  onClick={() => setOpenPopover('photo')}
                  className="text-[12px] font-semibold text-[var(--ink-primary)] underline underline-offset-2"
                >
                  + 选参考图
                </button>
              )}
              {draft.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft('')
                    if (mode === 'image') setActiveRecipe(null)
                  }}
                  className="text-[12px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                >
                  清空
                </button>
              )}
            </div>
          </div>
        )}

        {/* Input Row: Left Tilted Reference Card Slot + Right Auto-Bounded Textarea */}
        <div className="px-3.5 pt-2.5 pb-1.5 flex items-start gap-2.5">
          {refImages.length === 0 ? (
            <button
              type="button"
              onClick={() => togglePopover('photo')}
              aria-label="上传参考图"
              className={`group shrink-0 mt-0.5 w-[44px] h-[52px] rounded-[11px] -rotate-6 hover:rotate-0 transition-all duration-200 flex flex-col items-center justify-center gap-0.5 border press-scale ${
                needsPhotoHint || openPopover === 'photo'
                  ? 'bg-[var(--accent-soft)] border-[var(--obsidian)] text-[var(--ink-primary)]'
                  : 'bg-[var(--bg-recessed)]/90 border-[var(--border-strong)] border-dashed text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span className="text-[12px] font-medium leading-none scale-[0.86]">
                {uploadingRef ? '上传' : '参考'}
              </span>
            </button>
          ) : (
            <div className="shrink-0 flex items-center gap-1 pt-0.5">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => togglePopover('photo')}
                  aria-label="管理参考图"
                  className="block w-[46px] h-[54px] rounded-[11px] -rotate-3 overflow-hidden border-2 border-white shadow-[var(--shadow-card)] bg-[var(--bg-recessed)] press-scale"
                >
                  <img
                    src={refImages[0]}
                    alt="参考图"
                    className="w-full h-full object-cover object-top"
                  />
                </button>
                {refImages.length > 1 && (
                  <span className="absolute -bottom-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--obsidian)] text-white text-[12px] leading-[18px] font-semibold font-mono-num text-center">
                    {refImages.length}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => removeRefImage(0)}
                  aria-label="移除参考图"
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[var(--obsidian)] text-white flex items-center justify-center shadow-sm"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              {refImages.length < 4 && (
                <button
                  type="button"
                  onClick={() => togglePopover('photo')}
                  aria-label="继续添加参考图"
                  className="w-6 h-[50px] rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-recessed)]/60 flex items-center justify-center text-[var(--ink-secondary)] press-scale"
                >
                  <Plus className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          <div className="flex-1 min-w-0">
            {voiceActive ? (
              <div className="min-h-[48px] px-3 py-2 rounded-[14px] bg-[var(--accent-soft)] border border-[var(--border-strong)] flex items-center justify-between gap-2 anim-card-in">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="flex items-center gap-1 h-4" aria-hidden="true">
                    {[0, 120, 240, 160, 60].map((delay, i) => (
                      <span
                        key={i}
                        className="w-1 h-4 rounded-full bg-[var(--obsidian)] voice-bar"
                        style={{ animationDelay: `${delay}ms` }}
                      />
                    ))}
                  </div>
                  <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                    正在聆听描述…
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setVoiceActive(false)}
                    className="h-8 px-2 rounded-full text-[12px] font-medium text-[var(--ink-secondary)]"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleFinishVoice}
                    className="h-8 px-2.5 rounded-full bg-[var(--obsidian)] text-white text-[12px] font-semibold flex items-center gap-1 press-scale"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    <span>完成</span>
                  </button>
                </div>
              </div>
            ) : (
              <textarea
                ref={textareaRef}
                rows={2}
                value={draft}
                onFocus={() => {
                  setFocused(true)
                  setOpenPopover(null)
                }}
                onBlur={() => setFocused(false)}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault()
                    if (hasContent && !isImageBlocked && !isBusy) {
                      void sendPrompt()
                    }
                  }
                }}
                placeholder={placeholder}
                className="w-full resize-none bg-transparent outline-none text-[16px] leading-[1.4] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] py-0.5 min-h-[46px] overflow-y-auto"
              />
            )}
          </div>
        </div>

        {/* Quick Img2Img Chips ONLY when photo attached and prompt is short */}
        {showModifierChips && (
          <div className="px-3.5 pb-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {IMG2IMG_INTENTS.map((intent) => (
              <button
                key={intent}
                type="button"
                onClick={() => handleQuickIntent(intent)}
                className="h-7 px-2.5 rounded-full bg-[var(--bg-recessed)] hover:bg-[var(--bg-pressed)] text-[12px] font-medium text-[var(--ink-primary)] whitespace-nowrap shrink-0 press-scale"
              >
                + {intent}
              </button>
            ))}
          </div>
        )}

        {/* Bottom Parameter & Action Toolbar — Zero Clipping on 393px */}
        <div className="px-2.5 pb-2 pt-1 flex items-center justify-between gap-1.5 border-t border-[rgba(18,18,18,0.04)]">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 py-0.5">
            {mode === 'image' ? (
              <>
                <button
                  type="button"
                  onClick={() => togglePopover('model')}
                  aria-label="模型"
                  className={`h-8 px-2.5 rounded-full flex items-center gap-1 text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors press-scale ${
                    openPopover === 'model'
                      ? 'bg-[var(--obsidian)] text-white'
                      : 'bg-[var(--bg-recessed)] text-[var(--ink-primary)] hover:bg-[var(--bg-pressed)]'
                  }`}
                >
                  <Box className="w-3.5 h-3.5 shrink-0" />
                  <span>{modelMeta.shortLabel}</span>
                </button>

                <button
                  type="button"
                  onClick={() => togglePopover('ratio')}
                  aria-label="画面比例与清晰度"
                  className={`h-8 px-2.5 rounded-full flex items-center gap-1 text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors press-scale ${
                    openPopover === 'ratio'
                      ? 'bg-[var(--obsidian)] text-white'
                      : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Ratio className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-mono-num">{ratioLabel}</span>
                  <span aria-hidden="true" className="opacity-45">
                    ·
                  </span>
                  <span>{qualityBadge}</span>
                </button>

                <button
                  type="button"
                  onClick={() => togglePopover('count')}
                  aria-label={`选择生成数量: ${count}`}
                  className={`h-8 px-2.5 rounded-full flex items-center gap-1 text-[12px] font-semibold font-mono-num whitespace-nowrap shrink-0 transition-colors press-scale ${
                    openPopover === 'count'
                      ? 'bg-[var(--obsidian)] text-white'
                      : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>{count}张</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => togglePopover('chatModel')}
                  aria-label="对话模型"
                  className={`h-8 px-2.5 rounded-full flex items-center gap-1 text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors press-scale ${
                    openPopover === 'chatModel'
                      ? 'bg-[var(--obsidian)] text-white'
                      : 'bg-[var(--bg-recessed)] text-[var(--ink-primary)] hover:bg-[var(--bg-pressed)]'
                  }`}
                >
                  <Box className="w-3.5 h-3.5 shrink-0" />
                  <span className="max-w-[120px] truncate">
                    {!chatModel || chatModel === 'auto' ? '自动路由' : chatModel}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => togglePopover('photo')}
                  className="h-8 px-3 rounded-full bg-[var(--bg-recessed)] hover:bg-[var(--bg-pressed)] text-[12px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center gap-1.5 whitespace-nowrap shrink-0 press-scale"
                >
                  <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                  <span>带图提问</span>
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setOpenPopover(null)
                setVoiceActive((v) => !v)
              }}
              aria-label={voiceActive ? '关闭语音输入' : '语音描述'}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors press-scale ${
                voiceActive
                  ? 'bg-[var(--obsidian)] text-white'
                  : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)]'
              }`}
            >
              <Mic className="w-[17px] h-[17px]" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (isImageBlocked) {
                  showToast('当前线路仅支持对话，请在设置中切换生图线路', 'danger')
                  return
                }
                if (hasContent && !isBusy) void sendPrompt()
              }}
              disabled={(!hasContent && !isImageBlocked) || isBusy}
              aria-label={mode === 'image' ? '开始生成图片' : '发送消息'}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all press-scale ${
                hasContent && !isImageBlocked && !isBusy
                  ? 'bg-[var(--obsidian)] text-white shadow-[var(--shadow-card)] hover:bg-[var(--obsidian-pressed)]'
                  : 'bg-[var(--bg-recessed)] text-[var(--ink-muted)] cursor-not-allowed'
              }`}
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowUp className="w-[17px] h-[17px]" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Hidden File Inputs */}
      <input
        ref={albumInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          handleFiles(e.target.files)
          e.target.value = ''
        }}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          handleFiles(e.target.files)
          e.target.value = ''
        }}
        className="hidden"
      />
    </div>
  )
}

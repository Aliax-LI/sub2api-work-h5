import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  Box,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Layers,
  Loader2,
  Mic,
  Plus,
  Ratio,
  Sparkles,
  Square,
  Trash2,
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
import { ImageLightbox } from './ImageLightbox'

interface SpeechRecognitionAlternativeLike {
  transcript: string
}
interface SpeechRecognitionResultLike {
  isFinal: boolean
  0: SpeechRecognitionAlternativeLike
}
interface SpeechRecognitionEventLike {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}
interface SpeechRecognitionErrorEventLike {
  error: string
}
interface SpeechRecognitionInstance {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: SpeechRecognitionEventLike) => void) | null
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type SpeechRecognitionCtor = new () => SpeechRecognitionInstance

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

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
    moveRefImage,
    clearRefImages,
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
    ephemeralWorks,
    recentTemplateRefs,
    user,
    assistantStreaming,
    photoPickerTrigger,
    showToast,
    sendPrompt,
  } = useAppStore()

  const [focused, setFocused] = useState(false)
  const [openPopover, setOpenPopover] = useState<ActivePopover>(null)
  const [voiceActive, setVoiceActive] = useState(false)
  const [voiceLiveText, setVoiceLiveText] = useState('')
  const [voiceSeconds, setVoiceSeconds] = useState(0)
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null)
  const [previewIdx, setPreviewIdx] = useState<number | null>(null)

  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const albumInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const refStripRef = useRef<HTMLDivElement | null>(null)
  const speechRecRef = useRef<SpeechRecognitionInstance | null>(null)
  const voiceFinalTextRef = useRef('')
  const voiceInterimTextRef = useRef('')
  const voiceShouldContinueRef = useRef(false)
  const dragStateRef = useRef<{
    pointerId: number
    activeIdx: number
    startX: number
    startY: number
    moved: boolean
  } | null>(null)
  const lastTriggerRef = useRef(photoPickerTrigger)

  useEffect(() => {
    if (photoPickerTrigger > lastTriggerRef.current) {
      lastTriggerRef.current = photoPickerTrigger
      setOpenPopover('photo')
    }
  }, [photoPickerTrigger])

  const quickGallery = useMemo(() => {
    const urls: Array<{
      id: string
      url: string
      label: string
      isTemplate?: boolean
    }> = []
    const seen = new Set<string>()

    if (activeRecipe?.coverUrl && !seen.has(activeRecipe.coverUrl)) {
      seen.add(activeRecipe.coverUrl)
      urls.push({
        id: `active-${activeRecipe.id}`,
        url: activeRecipe.coverUrl,
        label: activeRecipe.title || '同款模板图',
        isTemplate: true,
      })
    }

    for (const tpl of recentTemplateRefs) {
      if (tpl.url && !seen.has(tpl.url)) {
        seen.add(tpl.url)
        urls.push({
          id: `tpl-${tpl.id}`,
          url: tpl.url,
          label: tpl.label || '同款模板图',
          isTemplate: true,
        })
      }
      if (urls.length >= 4) break
    }

    for (const w of [...works, ...ephemeralWorks]) {
      const fullUrl = w.imageUrl || w.thumbUrl
      if (fullUrl && !seen.has(fullUrl)) {
        seen.add(fullUrl)
        urls.push({ id: w.id, url: fullUrl, label: '我的作品' })
      }
      if (urls.length >= 8) break
    }

    return urls
  }, [activeRecipe, recentTemplateRefs, works, ephemeralWorks])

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

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    const nextTotal = Math.min(4, refImages.length + files.length)
    await uploadRefFiles(files)
    if (nextTotal <= 1) {
      setOpenPopover(null)
    }
  }

  const releaseVoiceResources = () => {
    voiceShouldContinueRef.current = false
    if (speechRecRef.current) {
      speechRecRef.current.onresult = null
      speechRecRef.current.onerror = null
      speechRecRef.current.onend = null
      try {
        speechRecRef.current.abort()
      } catch {
        // Ignore
      }
      speechRecRef.current = null
    }
  }

  useEffect(() => {
    return () => releaseVoiceResources()
  }, [])

  useEffect(() => {
    if (!voiceActive) return
    const timer = window.setInterval(() => {
      setVoiceSeconds((s) => s + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [voiceActive])

  const appendRecognizedText = (recognized: string) => {
    const clean = recognized.trim()
    if (!clean) {
      showToast('未检测到清晰的语音内容')
      return
    }
    const base = draft.trim()
    const sep = base && !/[，。！？、,.;:!\s]$/.test(base) ? '，' : ''
    setDraft(base ? `${base}${sep}${clean}` : clean)
    showToast('已填入语音识别内容', 'success')
    window.setTimeout(() => textareaRef.current?.focus(), 40)
  }

  const handleStartVoice = () => {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      showToast(
        '局域网 HTTP 环境受浏览器安全限制无法调用麦克风，请用 HTTPS / localhost 或手机键盘自带语音',
        'danger',
      )
      return
    }

    const SpeechCtor = getSpeechRecognitionCtor()
    if (!SpeechCtor) {
      showToast('当前浏览器不支持原生语音听写，请使用手机输入法自带语音输入')
      return
    }

    releaseVoiceResources()
    voiceFinalTextRef.current = ''
    voiceInterimTextRef.current = ''
    setVoiceLiveText('')
    setVoiceSeconds(0)
    setOpenPopover(null)

    try {
      const rec = new SpeechCtor()
      rec.lang = 'zh-CN'
      rec.continuous = true
      rec.interimResults = true
      voiceShouldContinueRef.current = true

      rec.onresult = (e) => {
        let interim = ''
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const seg = e.results[i]?.[0]?.transcript || ''
          if (e.results[i]?.isFinal) {
            voiceFinalTextRef.current += seg
          } else {
            interim += seg
          }
        }
        voiceInterimTextRef.current = interim
        setVoiceLiveText(`${voiceFinalTextRef.current}${interim}`.trim())
      }

      rec.onerror = (e) => {
        if (e.error === 'aborted' || e.error === 'no-speech') return
        releaseVoiceResources()
        setVoiceActive(false)
        if (e.error === 'not-allowed' || e.error === 'audio-capture') {
          showToast('未获得麦克风权限，请在浏览器地址栏允许麦克风访问', 'danger')
        } else {
          showToast(
            '当前浏览器语音服务不可用（WebView/国内网络限制），请使用输入法自带语音',
            'danger',
          )
        }
      }

      rec.onend = () => {
        if (voiceShouldContinueRef.current && speechRecRef.current === rec) {
          try {
            rec.start()
          } catch {
            // Ignore rapid restart race
          }
        }
      }

      speechRecRef.current = rec
      rec.start()
      setVoiceActive(true)
    } catch {
      releaseVoiceResources()
      setVoiceActive(false)
      showToast('当前浏览器不支持原生语音听写，请使用输入法自带语音输入')
    }
  }

  const handleCancelVoice = () => {
    releaseVoiceResources()
    setVoiceLiveText('')
    setVoiceActive(false)
  }

  const handleFinishVoice = async () => {
    voiceShouldContinueRef.current = false
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop()
      } catch {
        // Ignore
      }
    }
    await new Promise((r) => window.setTimeout(r, 120))
    const combined = `${voiceFinalTextRef.current}${voiceInterimTextRef.current}`.trim()
    releaseVoiceResources()
    setVoiceLiveText('')
    setVoiceActive(false)
    appendRecognizedText(combined)
  }

  const handleQuickIntent = (intent: string) => {
    const keepClause = '保留人物原有五官与细节'
    const current = draft.trim()

    if (current.includes(intent)) {
      const escaped = intent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      let cleaned = current
        .replace(new RegExp(`${escaped}(?:处理)?`, 'g'), '')
        .replace(/[，,、\s]*[，,、]+[，,、\s]*/g, '，')
        .replace(/^[，,、\s]+|[，,、\s]+$/g, '')
        .trim()
      if (cleaned === keepClause) {
        cleaned = ''
      }
      setDraft(cleaned)
      return
    }

    if (!current) {
      setDraft(`${intent}，${keepClause}`)
      return
    }

    if (current.endsWith(`，${keepClause}`)) {
      const prefix = current.slice(0, -`，${keepClause}`.length)
      setDraft(`${prefix}，${intent}，${keepClause}`)
      return
    }

    const sep = /[，。！？、,.;:!\s]$/.test(current) ? '' : '，'
    setDraft(`${current}${sep}${intent}`)
  }

  const needsPhotoHint = Boolean(
    mode === 'image' && activeRecipe?.requiresImage && refImages.length === 0,
  )
  const showModifierChips = Boolean(
    mode === 'image' && refImages.length > 0 && !activeRecipe,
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

      {/* 1. Photo Source & Multi-Reference Manager Popover */}
      {openPopover === 'photo' && (
        <div className="relative z-30 mb-2 rounded-[22px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] p-3.5 space-y-3 anim-pop-up">
          {refImages.length > 0 && (
            <div className="pb-2.5 border-b border-[var(--border-subtle)]">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    已选参考图 ({refImages.length}/4)
                  </span>
                  {refImages.length > 1 && (
                    <span className="text-[11px] text-[var(--ink-muted)] truncate">
                      拖拽或点箭头调序
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => clearRefImages()}
                  className="h-6 px-2 rounded-full text-[12px] font-medium text-[var(--ink-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--bg-recessed)] flex items-center gap-1 shrink-0 press-scale"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>清空</span>
                </button>
              </div>

              <div
                ref={refStripRef}
                className="grid grid-cols-4 gap-2 select-none"
              >
                {refImages.map((url, idx) => {
                  const isDragging = draggingIdx === idx
                  return (
                    <div
                      key={`${url}-${idx}`}
                      data-ref-slot={idx}
                      onPointerDown={(e) => {
                        if ((e.target as HTMLElement).closest('button')) return
                        e.currentTarget.setPointerCapture(e.pointerId)
                        dragStateRef.current = {
                          pointerId: e.pointerId,
                          activeIdx: idx,
                          startX: e.clientX,
                          startY: e.clientY,
                          moved: false,
                        }
                      }}
                      onPointerMove={(e) => {
                        const drag = dragStateRef.current
                        if (!drag || drag.pointerId !== e.pointerId) return
                        const dist = Math.hypot(
                          e.clientX - drag.startX,
                          e.clientY - drag.startY,
                        )
                        if (dist >= 7 && !drag.moved) {
                          drag.moved = true
                          setDraggingIdx(drag.activeIdx)
                        }
                        if (!drag.moved || !refStripRef.current) return

                        const slots =
                          refStripRef.current.querySelectorAll<HTMLElement>(
                            '[data-ref-slot]',
                          )
                        for (const slotEl of slots) {
                          const rect = slotEl.getBoundingClientRect()
                          if (
                            e.clientX >= rect.left &&
                            e.clientX <= rect.right &&
                            e.clientY >= rect.top - 24 &&
                            e.clientY <= rect.bottom + 24
                          ) {
                            const targetIdx = Number(slotEl.dataset.refSlot)
                            if (
                              Number.isFinite(targetIdx) &&
                              targetIdx !== drag.activeIdx
                            ) {
                              moveRefImage(drag.activeIdx, targetIdx)
                              drag.activeIdx = targetIdx
                              setDraggingIdx(targetIdx)
                            }
                            break
                          }
                        }
                      }}
                      onPointerUp={(e) => {
                        const drag = dragStateRef.current
                        if (!drag || drag.pointerId !== e.pointerId) return
                        const wasTap = !drag.moved
                        dragStateRef.current = null
                        setDraggingIdx(null)
                        if (wasTap) {
                          setPreviewIdx(idx)
                        }
                      }}
                      onPointerCancel={() => {
                        dragStateRef.current = null
                        setDraggingIdx(null)
                      }}
                      className={`relative aspect-[3/4] rounded-[12px] overflow-hidden border bg-[var(--bg-recessed)] touch-none transition-transform duration-150 ${
                        isDragging
                          ? 'scale-105 z-10 border-[var(--obsidian)] ring-2 ring-[rgba(18,18,18,0.2)] shadow-[var(--shadow-float)]'
                          : idx === 0
                            ? 'border-[var(--obsidian)]/40 cursor-grab'
                            : 'border-[var(--border-subtle)] cursor-grab'
                      }`}
                    >
                      <img
                        src={url}
                        alt={`参考图 ${idx + 1}`}
                        draggable={false}
                        className="w-full h-full object-cover object-top pointer-events-none"
                      />

                      {/* Order Badge */}
                      <span
                        className={`absolute top-1 left-1 px-1.5 h-[18px] rounded-full text-[10px] font-semibold font-mono-num flex items-center pointer-events-none ${
                          idx === 0
                            ? 'bg-[var(--obsidian)] text-white'
                            : 'bg-black/55 backdrop-blur-xs text-white'
                        }`}
                      >
                        {idx === 0 ? '主图' : `图${idx + 1}`}
                      </span>

                      {/* Delete Individual Image */}
                      <button
                        type="button"
                        aria-label={`删除第 ${idx + 1} 张参考图`}
                        onClick={(e) => {
                          e.stopPropagation()
                          removeRefImage(idx)
                        }}
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/68 hover:bg-black text-white flex items-center justify-center shadow-xs active:scale-90"
                      >
                        <X className="w-3 h-3" />
                      </button>

                      {/* Left / Right Position Swap Controls */}
                      {refImages.length > 1 && (
                        <div className="absolute inset-x-0 bottom-0 px-1 py-1 bg-gradient-to-t from-black/72 via-black/35 to-transparent flex items-center justify-between">
                          <button
                            type="button"
                            disabled={idx === 0}
                            aria-label="前移一张"
                            onClick={(e) => {
                              e.stopPropagation()
                              moveRefImage(idx, idx - 1)
                            }}
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-white transition-opacity ${
                              idx === 0
                                ? 'opacity-25 cursor-default'
                                : 'bg-white/20 hover:bg-white/35 active:scale-90'
                            }`}
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === refImages.length - 1}
                            aria-label="后移一张"
                            onClick={(e) => {
                              e.stopPropagation()
                              moveRefImage(idx, idx + 1)
                            }}
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-white transition-opacity ${
                              idx === refImages.length - 1
                                ? 'opacity-25 cursor-default'
                                : 'bg-white/20 hover:bg-white/35 active:scale-90'
                            }`}
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}

                {refImages.length < 4 && (
                  <button
                    type="button"
                    onClick={() => albumInputRef.current?.click()}
                    aria-label="继续添加参考图"
                    className="aspect-[3/4] rounded-[12px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-recessed)]/65 hover:bg-[var(--bg-recessed)] flex flex-col items-center justify-center gap-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] press-scale"
                  >
                    <Plus className="w-4 h-4" />
                    <span className="text-[11px] font-medium">添加</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <div>
            {refImages.length === 0 && (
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
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={refImages.length >= 4}
                onClick={() => albumInputRef.current?.click()}
                className={`h-10 rounded-[14px] px-3 flex items-center justify-center gap-2 text-[13px] font-semibold press-scale ${
                  refImages.length >= 4
                    ? 'bg-[var(--bg-recessed)] text-[var(--ink-muted)] cursor-not-allowed'
                    : 'bg-[var(--obsidian)] text-white'
                }`}
              >
                <ImagePlus className="w-4 h-4" />
                <span>从相册选择</span>
              </button>
              <button
                type="button"
                disabled={refImages.length >= 4}
                onClick={() => cameraInputRef.current?.click()}
                className={`h-10 rounded-[14px] px-3 flex items-center justify-center gap-2 text-[13px] font-semibold press-scale ${
                  refImages.length >= 4
                    ? 'bg-[var(--bg-recessed)] text-[var(--ink-muted)] cursor-not-allowed'
                    : 'bg-[var(--bg-recessed)] hover:bg-[var(--bg-pressed)] text-[var(--ink-primary)]'
                }`}
              >
                <Camera className="w-4 h-4" />
                <span>相机实拍</span>
              </button>
            </div>
          </div>

          {quickGallery.length > 0 && (
            <div>
              <p className="text-[12px] font-medium text-[var(--ink-muted)] mb-2">
                快速选用近期图片
              </p>
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {quickGallery.map((item) => {
                  const selectedIdx = refImages.indexOf(item.url)
                  const selected = selectedIdx !== -1
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (selected) {
                          removeRefImage(selectedIdx)
                          return
                        }
                        if (refImages.length >= 4) {
                          showToast('最多添加 4 张参考图')
                          return
                        }
                        const nextTotal = refImages.length + 1
                        addRefImage(item.url)
                        if (nextTotal <= 1) {
                          setOpenPopover(null)
                        }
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
                      {item.isTemplate && (
                        <span className="absolute bottom-0 inset-x-0 py-0.5 bg-black/58 text-[10px] leading-none font-medium text-white text-center pointer-events-none">
                          同款
                        </span>
                      )}
                      {selected && (
                        <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-[var(--obsidian)] text-white text-[10px] font-bold font-mono-num flex items-center justify-center">
                          {selectedIdx + 1}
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
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--border-subtle)] min-w-0 max-w-[80%]">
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

            <div className="flex items-center shrink-0">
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
          ) : refImages.length === 1 ? (
            <div className="shrink-0 flex items-center gap-1 pt-0.5">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => togglePopover('photo')}
                  aria-label="展开管理参考图"
                  className="block w-[46px] h-[54px] rounded-[11px] -rotate-3 overflow-hidden border-2 border-white shadow-[var(--shadow-card)] bg-[var(--bg-recessed)] press-scale"
                >
                  <img
                    src={refImages[0]}
                    alt="参考图"
                    className="w-full h-full object-cover object-top"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => removeRefImage(0)}
                  aria-label="移除参考图"
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[var(--obsidian)] text-white flex items-center justify-center shadow-sm"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => togglePopover('photo')}
                aria-label="继续添加参考图"
                className="w-6 h-[50px] rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-recessed)]/60 flex items-center justify-center text-[var(--ink-secondary)] press-scale"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <div className="shrink-0 flex items-center pt-0.5 pr-1">
              <button
                type="button"
                onClick={() => togglePopover('photo')}
                aria-label={`展开管理 ${refImages.length} 张参考图`}
                className="relative w-[54px] h-[56px] flex items-center justify-center press-scale"
              >
                {/* Second image fanned behind */}
                <span className="absolute right-0.5 top-0.5 w-[42px] h-[50px] rounded-[10px] rotate-6 overflow-hidden border-2 border-white shadow-[var(--shadow-card)] bg-[var(--bg-recessed)]">
                  <img
                    src={refImages[1]}
                    alt=""
                    className="w-full h-full object-cover object-top opacity-90"
                  />
                </span>
                {/* Primary (#1) image on top */}
                <span className="relative z-10 -ml-1.5 w-[44px] h-[52px] rounded-[11px] -rotate-3 overflow-hidden border-2 border-white shadow-[var(--shadow-card)] bg-[var(--bg-recessed)] block">
                  <img
                    src={refImages[0]}
                    alt="参考图组"
                    className="w-full h-full object-cover object-top"
                  />
                </span>
                <span className="absolute -bottom-1 -right-1 z-20 px-1.5 h-[19px] rounded-full bg-[var(--obsidian)] text-white text-[11px] leading-[19px] font-semibold font-mono-num shadow-sm">
                  {refImages.length}张
                </span>
              </button>
            </div>
          )}

          <div className="flex-1 min-w-0">
            {voiceActive ? (
              <div className="min-h-[48px] px-3 py-2 rounded-[14px] bg-[var(--accent-soft)] border border-[var(--border-strong)] flex items-center justify-between gap-2 anim-card-in">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="flex items-center gap-1 h-4 shrink-0" aria-hidden="true">
                    {[0, 120, 240, 160, 60].map((delay, i) => (
                      <span
                        key={i}
                        className="w-1 h-4 rounded-full bg-[var(--obsidian)] voice-bar"
                        style={{ animationDelay: `${delay}ms` }}
                      />
                    ))}
                  </div>
                  <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                    {voiceLiveText
                      ? voiceLiveText
                      : `正在聆听 (${voiceSeconds}s)…`}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleCancelVoice}
                    className="h-8 px-2 rounded-full text-[12px] font-medium text-[var(--ink-secondary)]"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleFinishVoice()}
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

        {/* Quick Img2Img Toggleable Chips when reference photo(s) attached */}
        {showModifierChips && (
          <div className="px-3.5 pb-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {IMG2IMG_INTENTS.map((intent) => {
              const selected = draft.includes(intent)
              return (
                <button
                  key={intent}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleQuickIntent(intent)}
                  className={`h-7 px-2.5 rounded-full text-[12px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors press-scale ${
                    selected
                      ? 'bg-[var(--obsidian)] text-white'
                      : 'bg-[var(--bg-recessed)] hover:bg-[var(--bg-pressed)] text-[var(--ink-primary)]'
                  }`}
                >
                  {selected ? (
                    <>
                      <span>{intent}</span>
                      <X className="w-3 h-3 opacity-80" />
                    </>
                  ) : (
                    <span>+ {intent}</span>
                  )}
                </button>
              )
            })}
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
                if (voiceActive) {
                  void handleFinishVoice()
                } else {
                  handleStartVoice()
                }
              }}
              aria-label={voiceActive ? '结束并识别语音' : '语音描述'}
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
          void handleFiles(e.target.files)
          e.target.value = ''
        }}
        className="hidden"
      />

      <ImageLightbox
        open={previewIdx !== null && refImages.length > 0}
        images={refImages}
        initialIndex={previewIdx ?? 0}
        alt="参考图预览"
        onClose={() => setPreviewIdx(null)}
        allowDownload={false}
      />
    </div>
  )
}

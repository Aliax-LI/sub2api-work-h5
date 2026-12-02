import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  Camera,
  Check,
  ImagePlus,
  Mic,
  Plus,
  SlidersHorizontal,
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

const IMG2IMG_INTENTS = [
  '胶片质感',
  '电影侧逆光',
  '杂志棚拍',
  '自然散景',
] as const

const RATIO_BOX_DIM: Record<AspectRatioId, { w: number; h: number }> = {
  auto: { w: 14, h: 14 },
  '1:1': { w: 14, h: 14 },
  '3:4': { w: 12, h: 16 },
  '4:3': { w: 16, h: 12 },
  '9:16': { w: 10, h: 17 },
  '16:9': { w: 18, h: 10 },
}

export function ComposerDock({ mode }: ComposerDockProps) {
  const {
    draft,
    setDraft,
    refImages,
    addRefImage,
    removeRefImage,
    activeRecipe,
    setActiveRecipe,
    expandActiveRecipeToDraft,
    imageModel,
    ratio,
    count,
    quality,
    setImageParams,
    availableImageModels,
    works,
    inspirationItems,
    user,
    showToast,
    sendPrompt,
  } = useAppStore()

  const [focused, setFocused] = useState(false)
  const [photoTrayOpen, setPhotoTrayOpen] = useState(false)
  const [specTrayOpen, setSpecTrayOpen] = useState(false)
  const [voiceActive, setVoiceActive] = useState(false)

  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const albumInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)

  const quickGallery = useMemo(() => {
    const urls: Array<{ id: string; url: string; label: string }> = []
    const seen = new Set<string>()
    for (const w of works) {
      if (w.thumbUrl && !seen.has(w.thumbUrl)) {
        seen.add(w.thumbUrl)
        urls.push({ id: w.id, url: w.thumbUrl, label: '我的作品' })
      }
      if (urls.length >= 2) break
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

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(116, Math.max(44, el.scrollHeight))}px`
  }, [draft, voiceActive])

  const hasContent = Boolean(draft.trim() || refImages.length > 0 || activeRecipe)
  const isImageBlocked = mode === 'image' && !user.boundGroupAllowsImage
  const shortModel = imageModel.replace('gpt-', '').replace('image-', 'Image ')

  const placeholder =
    mode === 'assistant'
      ? '聊聊画面想法，帮你写出能直接出图的描述…'
      : activeRecipe
        ? '补充人物、服饰或场景细节（选填）…'
        : refImages.length > 0
          ? '告诉我想怎么改这张图，如：换胶片光影…'
          : '描述想拍的画面，或先传一张照片…'

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    Array.from(files)
      .slice(0, 4)
      .forEach((file) => {
        const reader = new FileReader()
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            addRefImage(reader.result)
          }
        }
        reader.readAsDataURL(file)
      })
    setPhotoTrayOpen(false)
  }

  const handleFinishVoice = () => {
    setVoiceActive(false)
    const sampleSpoken =
      mode === 'image'
        ? '午后咖啡馆窗边自然光人像，柯达 35mm 胶片柔和颗粒'
        : '帮我设计两组街头雨夜霓虹人像的提示词方案'
    setDraft(draft.trim() ? `${draft.trim()}，${sampleSpoken}` : sampleSpoken)
    showToast('已填入语音描述', 'success')
  }

  const handleQuickIntent = (intent: string) => {
    const next = draft.trim() ? `${draft.trim()}，${intent}` : `${intent}处理，保留人物原有五官与细节`
    setDraft(next)
    textareaRef.current?.focus()
  }

  const closePopovers = () => {
    setPhotoTrayOpen(false)
    setSpecTrayOpen(false)
  }

  return (
    <div className="relative z-30 shrink-0 px-3 pt-1.5 pb-2.5">
      {(photoTrayOpen || specTrayOpen) && (
        <div
          aria-hidden="true"
          onClick={closePopovers}
          className="fixed inset-0 z-20 bg-[rgba(20,21,26,0.16)] anim-scrim-in"
        />
      )}

      {/* Photo Source Popover */}
      {photoTrayOpen && (
        <div className="relative z-30 mb-2.5 rounded-[22px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] p-3.5 anim-pop-up">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
              添加参考照片（最多 4 张）
            </span>
            <span className="text-[12px] text-[var(--ink-muted)] font-mono-num">
              {refImages.length}/4
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 mb-3">
            <button
              type="button"
              onClick={() => albumInputRef.current?.click()}
              className="h-11 rounded-[14px] bg-[var(--bg-recessed)] hover:bg-[var(--bg-pressed)] px-3 flex items-center justify-center gap-2 text-[13px] font-semibold text-[var(--ink-primary)] press-scale"
            >
              <ImagePlus className="w-4 h-4 text-[var(--accent-ink)]" />
              <span>手机相册</span>
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="h-11 rounded-[14px] bg-[var(--bg-recessed)] hover:bg-[var(--bg-pressed)] px-3 flex items-center justify-center gap-2 text-[13px] font-semibold text-[var(--ink-primary)] press-scale"
            >
              <Camera className="w-4 h-4 text-[var(--ink-primary)]" />
              <span>现场拍摄</span>
            </button>
          </div>

          {quickGallery.length > 0 && (
            <div>
              <p className="text-[12px] font-medium text-[var(--ink-muted)] mb-2">
                最近使用与灵感样片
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
                        setPhotoTrayOpen(false)
                      }}
                      className={`relative shrink-0 w-14 h-14 rounded-[12px] overflow-hidden border transition-all press-scale ${
                        selected
                          ? 'border-[var(--accent)] ring-2 ring-[rgba(240,68,35,0.22)]'
                          : 'border-[var(--border-subtle)]'
                      }`}
                    >
                      <img
                        src={item.url}
                        alt={item.label}
                        className="w-full h-full object-cover"
                      />
                      {selected && (
                        <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[var(--accent)] text-white flex items-center justify-center">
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

      {/* Studio Spec Popover */}
      {specTrayOpen && mode === 'image' && (
        <div className="relative z-30 mb-2.5 rounded-[22px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] p-4 space-y-3.5 anim-pop-up">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] font-semibold text-[var(--ink-secondary)]">
                画幅比例
              </span>
              <span className="text-[12px] text-[var(--ink-muted)] font-mono-num">
                {ASPECT_RATIOS.find((r) => r.id === ratio)?.sizeValue}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {ASPECT_RATIOS.map((r) => {
                const active = ratio === r.id
                const dim = RATIO_BOX_DIM[r.id]
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setImageParams({ ratio: r.id })}
                    className={`h-11 rounded-[12px] px-2.5 flex items-center justify-center gap-2 text-[12px] font-semibold whitespace-nowrap border transition-all press-scale ${
                      active
                        ? 'bg-[var(--obsidian)] text-white border-[var(--obsidian)] shadow-[var(--shadow-card)]'
                        : 'bg-[var(--bg-recessed)] text-[var(--ink-primary)] border-transparent hover:bg-[var(--bg-pressed)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block rounded-[2px] border-[1.5px] shrink-0 ${
                        active ? 'border-white' : 'border-[var(--ink-secondary)]'
                      } ${r.id === 'auto' ? 'border-dashed' : ''}`}
                      style={{ width: `${dim.w}px`, height: `${dim.h}px` }}
                    />
                    <span className="font-mono-num">{r.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-[12px] font-semibold text-[var(--ink-secondary)] mb-1.5">
                画质
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {IMAGE_QUALITIES.map((q) => {
                  const active = quality === q.id
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setImageParams({ quality: q.id })}
                      className={`h-10 rounded-[10px] text-[12px] font-semibold whitespace-nowrap transition-colors press-scale ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] border border-[rgba(240,68,35,0.28)]'
                          : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      {q.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <p className="text-[12px] font-semibold text-[var(--ink-secondary)] mb-1.5">
                每次张数
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {IMAGE_COUNTS.map((c) => {
                  const active = count === c
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setImageParams({ count: c })}
                      className={`h-10 rounded-[10px] text-[12px] font-semibold font-mono-num whitespace-nowrap transition-colors press-scale ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] border border-[rgba(240,68,35,0.28)]'
                          : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      {c} 张
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div>
            <p className="text-[12px] font-semibold text-[var(--ink-secondary)] mb-1.5">
              出图模型
            </p>
            <div className="flex flex-wrap gap-1.5">
              {availableImageModels.map((m) => {
                const active = imageModel === m
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setImageParams({ imageModel: m })
                      setSpecTrayOpen(false)
                    }}
                    className={`h-10 px-3 rounded-full text-[12px] font-semibold whitespace-nowrap transition-colors press-scale ${
                      active
                        ? 'bg-[var(--obsidian)] text-white'
                        : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    {m}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Main Floating Two-Tier Composer Card */}
      <div
        className={`relative z-30 rounded-[24px] bg-[var(--bg-surface)] border transition-all duration-200 ease-[var(--ease-out-expo)] ${
          focused
            ? 'border-[rgba(240,68,35,0.34)] shadow-[var(--shadow-composer-focus)]'
            : 'border-[var(--border-subtle)] shadow-[var(--shadow-composer)]'
        }`}
      >
        {/* Active Recipe Bar */}
        {activeRecipe && mode === 'image' && (
          <div className="mx-2.5 mt-2.5 px-2.5 py-2 rounded-[14px] bg-[var(--accent-soft)] border border-[rgba(240,68,35,0.18)] flex items-center gap-2.5 anim-card-in">
            <img
              src={activeRecipe.coverUrl}
              alt={activeRecipe.title}
              className="w-9 h-9 rounded-[10px] object-cover shrink-0 bg-[var(--bg-recessed)]"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0" />
                <span className="text-[12px] font-semibold text-[var(--accent-ink)] truncate">
                  同款 · {activeRecipe.title}
                </span>
              </div>
              {activeRecipe.requiresImage && refImages.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setPhotoTrayOpen(true)}
                  className="mt-0.5 text-[12px] font-semibold text-[var(--ink-primary)] underline underline-offset-2"
                >
                  + 点此添加人物或场景照片
                </button>
              ) : (
                <p className="text-[12px] text-[var(--ink-secondary)] truncate">
                  {activeRecipe.prompt}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={expandActiveRecipeToDraft}
              className="h-9 px-2.5 rounded-[10px] bg-white/80 text-[12px] font-semibold text-[var(--ink-primary)] whitespace-nowrap shrink-0 press-scale"
            >
              编辑词
            </button>
            <button
              type="button"
              onClick={() => setActiveRecipe(null)}
              aria-label="清除同款"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:bg-white/70 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Attached Reference Photos Strip + 1-Tap Img2Img Intent Chips */}
        {refImages.length > 0 && (
          <div className="px-3 pt-3 space-y-2 anim-card-in">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {refImages.map((src, idx) => (
                <div key={`${src.slice(0, 24)}-${idx}`} className="relative shrink-0">
                  <img
                    src={src}
                    alt={`参考图 ${idx + 1}`}
                    className="w-14 h-14 rounded-[12px] object-cover border border-[var(--border-subtle)] bg-[var(--bg-recessed)]"
                  />
                  <button
                    type="button"
                    onClick={() => removeRefImage(idx)}
                    aria-label={`移除参考图 ${idx + 1}`}
                    className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-[var(--obsidian)] text-white flex items-center justify-center shadow-sm"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {refImages.length < 4 && (
                <button
                  type="button"
                  onClick={() => setPhotoTrayOpen(true)}
                  aria-label="继续添加照片"
                  className="w-14 h-14 rounded-[12px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-recessed)]/60 flex items-center justify-center text-[var(--ink-secondary)] shrink-0 press-scale"
                >
                  <Plus className="w-5 h-5" />
                </button>
              )}
            </div>

            {mode === 'image' && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {IMG2IMG_INTENTS.map((intent) => (
                  <button
                    key={intent}
                    type="button"
                    onClick={() => handleQuickIntent(intent)}
                    className="h-8 px-2.5 rounded-full bg-[var(--bg-recessed)] hover:bg-[var(--bg-pressed)] text-[12px] font-medium text-[var(--ink-primary)] whitespace-nowrap shrink-0 press-scale"
                  >
                    + {intent}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Textarea OR Interactive Voice Waveform */}
        <div className="px-3.5 pt-3 pb-1">
          {voiceActive ? (
            <div className="min-h-[48px] px-3 py-2 rounded-[16px] bg-[var(--accent-soft)] border border-[rgba(240,68,35,0.22)] flex items-center justify-between gap-2 anim-card-in">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex items-center gap-1 h-6" aria-hidden="true">
                  {[0, 120, 240, 160, 60].map((delay, i) => (
                    <span
                      key={i}
                      className="w-1 h-5 rounded-full bg-[var(--accent)] voice-bar"
                      style={{ animationDelay: `${delay}ms` }}
                    />
                  ))}
                </div>
                <span className="text-[13px] font-semibold text-[var(--accent-ink)] truncate">
                  正在聆听灵感描述…
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setVoiceActive(false)}
                  className="h-9 px-2.5 rounded-full text-[12px] font-medium text-[var(--ink-secondary)] hover:bg-white/70"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleFinishVoice}
                  className="h-9 px-3 rounded-full bg-[var(--obsidian)] text-white text-[12px] font-semibold flex items-center gap-1 press-scale"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>说完了</span>
                </button>
              </div>
            </div>
          ) : (
            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              onFocus={() => {
                setFocused(true)
                closePopovers()
              }}
              onBlur={() => setFocused(false)}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  if (hasContent && !isImageBlocked) sendPrompt()
                }
              }}
              placeholder={placeholder}
              className="w-full resize-none bg-transparent text-[16px] leading-[1.45] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] py-1.5 min-h-[44px] max-h-[116px]"
            />
          )}
        </div>

        {/* Unified Bottom Action Bar inside Floating Card */}
        <div className="px-2.5 pb-2.5 pt-0.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSpecTrayOpen(false)
                setPhotoTrayOpen((v) => !v)
              }}
              aria-label="添加参考照片"
              className={`relative w-11 h-11 rounded-full flex items-center justify-center transition-colors press-scale shrink-0 ${
                photoTrayOpen || refImages.length > 0
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                  : 'bg-[var(--bg-recessed)] text-[var(--ink-primary)] hover:bg-[var(--bg-pressed)]'
              }`}
            >
              <Plus className="w-5 h-5" />
              {refImages.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent)] text-white text-[12px] leading-[18px] font-semibold font-mono-num text-center">
                  {refImages.length}
                </span>
              )}
            </button>

            {mode === 'image' ? (
              <button
                type="button"
                onClick={() => {
                  setPhotoTrayOpen(false)
                  setSpecTrayOpen((v) => !v)
                }}
                className={`h-11 px-3 rounded-full flex items-center gap-1.5 text-[12px] font-semibold whitespace-nowrap transition-colors press-scale min-w-0 ${
                  specTrayOpen
                    ? 'bg-[var(--obsidian)] text-white'
                    : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{shortModel}</span>
                <span aria-hidden="true" className="opacity-45">
                  ·
                </span>
                <span className="font-mono-num shrink-0">{ratio}</span>
                <span aria-hidden="true" className="opacity-45">
                  ·
                </span>
                <span className="font-mono-num shrink-0">{count}张</span>
              </button>
            ) : (
              <span className="text-[12px] text-[var(--ink-muted)] pl-1 truncate">
                自动提炼可执行提示词
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                closePopovers()
                setVoiceActive((v) => !v)
              }}
              aria-label={voiceActive ? '关闭语音输入' : '语音描述'}
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors press-scale ${
                voiceActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                  : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)]'
              }`}
            >
              <Mic className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (isImageBlocked) {
                  showToast('当前线路仅支持对话，请在设置中切换生图线路', 'danger')
                  return
                }
                if (hasContent) sendPrompt()
              }}
              disabled={!hasContent && !isImageBlocked}
              aria-label={mode === 'image' ? '开始生成图片' : '发送消息'}
              className={`relative w-11 h-11 rounded-full flex items-center justify-center transition-all press-scale ${
                hasContent && !isImageBlocked
                  ? 'bg-[var(--obsidian)] text-white shadow-[var(--shadow-card)] hover:bg-[var(--obsidian-pressed)]'
                  : 'bg-[var(--bg-recessed)] text-[var(--ink-muted)] cursor-not-allowed'
              }`}
            >
              <ArrowUp className="w-5 h-5" />
              {hasContent && mode === 'image' && !isImageBlocked && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--accent)]"
                />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Hidden File Inputs for Mobile Album & Camera */}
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

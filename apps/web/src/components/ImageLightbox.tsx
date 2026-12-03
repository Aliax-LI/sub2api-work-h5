import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  Eye,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { buildFileDownloadUrl } from '../lib/api'
import { triggerImageDownload } from '../lib/localMediaDb'
import {
  formatRatioLabel,
  getCachedImageDimensions,
  recordImageDimensions,
  type ImageDimensions,
} from '../lib/imageRatioCache'
import { BeforeAfterSlider } from './BeforeAfterSlider'

export interface ImageLightboxProps {
  open: boolean
  images: string[]
  initialIndex?: number
  /** Optional 1-to-1 reference image URL (only passed for single-reference tasks) */
  compareOriginalUrl?: string
  initialCompareMode?: boolean
  alt?: string
  onClose: () => void
  actionLabel?: string
  onAction?: (currentUrl: string, index: number) => void
  secondaryLabel?: string
  onSecondaryAction?: (currentUrl: string, index: number) => void
  allowDownload?: boolean
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

export function ImageLightbox({
  open,
  images,
  initialIndex = 0,
  compareOriginalUrl,
  initialCompareMode = false,
  alt = '图片预览',
  onClose,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
  allowDownload = true,
}: ImageLightboxProps) {
  const validImages = images.filter(Boolean)
  const [index, setIndex] = useState(initialIndex)
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dims, setDims] = useState<ImageDimensions | null>(null)
  const [compareMode, setCompareMode] = useState(false)
  const [peekingOriginal, setPeekingOriginal] = useState(false)

  const lastTapRef = useRef(0)
  const dragStartRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)
  const swipeStartXRef = useRef<number | null>(null)
  const pinchStartRef = useRef<{
    dist: number
    baseScale: number
  } | null>(null)

  const safeIdx = clamp(index, 0, Math.max(0, validImages.length - 1))
  const currentUrl = validImages[safeIdx] || ''
  const canCompare = Boolean(compareOriginalUrl && compareOriginalUrl !== currentUrl)

  useEffect(() => {
    if (!open) return
    setIndex(clamp(initialIndex, 0, Math.max(0, validImages.length - 1)))
    setScale(1)
    setOffset({ x: 0, y: 0 })
    setCompareMode(Boolean(initialCompareMode && canCompare))
    setPeekingOriginal(false)
  }, [open, initialIndex, initialCompareMode, canCompare, validImages.length])

  useEffect(() => {
    if (!open) return
    setScale(1)
    setOffset({ x: 0, y: 0 })
    setPeekingOriginal(false)
    setDims(getCachedImageDimensions(currentUrl) || null)
  }, [open, currentUrl])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (compareMode) {
          setCompareMode(false)
        } else {
          onClose()
        }
      } else if (!compareMode && e.key === 'ArrowLeft' && validImages.length > 1) {
        setIndex((i) => (i - 1 + validImages.length) % validImages.length)
      } else if (!compareMode && e.key === 'ArrowRight' && validImages.length > 1) {
        setIndex((i) => (i + 1) % validImages.length)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, compareMode, onClose, validImages.length])

  if (!open || !currentUrl) return null

  const resetZoom = () => {
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }

  const toggleZoom = () => {
    if (scale > 1.05) {
      resetZoom()
    } else {
      setScale(2.2)
      setOffset({ x: 0, y: 0 })
    }
  }

  const handleDownload = () => {
    const filename = `guangxia-${Date.now()}.jpg`
    void triggerImageDownload(currentUrl, filename, buildFileDownloadUrl)
  }

  const ratioTag = dims ? formatRatioLabel(dims.width, dims.height) : ''
  const displayedSrc =
    peekingOriginal && canCompare ? compareOriginalUrl! : currentUrl

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-[80] bg-[#0B0B0C]/96 backdrop-blur-xl flex flex-col select-none anim-scrim-in"
      onClick={() => {
        if (!compareMode && scale <= 1.02) onClose()
      }}
    >
      {/* Top Darkroom Header */}
      <header
        className="shrink-0 px-4 pb-2.5 flex items-center justify-between gap-2 z-20"
        style={{ paddingTop: 'max(14px, var(--safe-top))' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 min-w-0">
          {validImages.length > 1 && (
            <span className="h-8 px-3 rounded-full bg-white/14 text-white text-[12px] font-semibold font-mono-num flex items-center shrink-0">
              {safeIdx + 1} / {validImages.length}
            </span>
          )}
          {dims && (
            <span className="h-8 px-3 rounded-full bg-white/10 text-white/85 text-[12px] font-medium font-mono-num flex items-center gap-1.5 truncate">
              <span>
                {dims.width} × {dims.height}
              </span>
              {ratioTag && (
                <>
                  <span className="text-white/35">·</span>
                  <span>{ratioTag}</span>
                </>
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canCompare && (
            <button
              type="button"
              onClick={() => {
                resetZoom()
                setCompareMode((v) => !v)
              }}
              className={`h-9 px-3 rounded-full text-[12px] font-semibold flex items-center gap-1.5 transition press-scale ${
                compareMode
                  ? 'bg-white text-[#121212]'
                  : 'bg-white/14 hover:bg-white/22 text-white'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>{compareMode ? '退出对比' : '对比'}</span>
            </button>
          )}

          {!compareMode && scale > 1.05 && (
            <button
              type="button"
              aria-label="重置缩放"
              onClick={resetZoom}
              className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/20 text-white flex items-center justify-center active:scale-95 transition"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}

          {!compareMode && (
            <button
              type="button"
              aria-label={scale > 1.05 ? '缩小画面' : '放大画面'}
              onClick={toggleZoom}
              className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/20 text-white flex items-center justify-center active:scale-95 transition"
            >
              {scale > 1.05 ? (
                <ZoomOut className="w-[17px] h-[17px]" />
              ) : (
                <ZoomIn className="w-[17px] h-[17px]" />
              )}
            </button>
          )}

          <button
            type="button"
            aria-label="关闭预览"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/16 hover:bg-white/24 text-white flex items-center justify-center active:scale-95 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Center Stage: Default Clean Result Preview OR Optional Split Slider */}
      <div
        className="flex-1 min-h-0 relative flex items-center justify-center overflow-hidden px-3 py-2 touch-none"
        onTouchStart={(e) => {
          if (compareMode) return
          if (e.touches.length === 2) {
            const dx = e.touches[0].clientX - e.touches[1].clientX
            const dy = e.touches[0].clientY - e.touches[1].clientY
            pinchStartRef.current = {
              dist: Math.hypot(dx, dy) || 1,
              baseScale: scale,
            }
            swipeStartXRef.current = null
          } else if (e.touches.length === 1 && scale <= 1.02 && validImages.length > 1) {
            swipeStartXRef.current = e.touches[0].clientX
          }
        }}
        onTouchMove={(e) => {
          if (compareMode) return
          if (e.touches.length === 2 && pinchStartRef.current) {
            e.preventDefault()
            const dx = e.touches[0].clientX - e.touches[1].clientX
            const dy = e.touches[0].clientY - e.touches[1].clientY
            const dist = Math.hypot(dx, dy) || 1
            const nextScale = clamp(
              pinchStartRef.current.baseScale * (dist / pinchStartRef.current.dist),
              1,
              3.5,
            )
            setScale(nextScale)
            if (nextScale <= 1.02) setOffset({ x: 0, y: 0 })
          }
        }}
        onTouchEnd={(e) => {
          pinchStartRef.current = null
          if (
            !compareMode &&
            swipeStartXRef.current !== null &&
            scale <= 1.02 &&
            validImages.length > 1 &&
            e.changedTouches.length > 0
          ) {
            const deltaX = e.changedTouches[0].clientX - swipeStartXRef.current
            if (deltaX <= -48) {
              setIndex((i) => (i + 1) % validImages.length)
            } else if (deltaX >= 48) {
              setIndex((i) => (i - 1 + validImages.length) % validImages.length)
            }
          }
          swipeStartXRef.current = null
        }}
      >
        {compareMode && canCompare ? (
          <BeforeAfterSlider
            originalUrl={compareOriginalUrl!}
            resultUrl={currentUrl}
            darkStage
          />
        ) : (
          <>
            {validImages.length > 1 && scale <= 1.02 && (
              <>
                <button
                  type="button"
                  aria-label="上一张"
                  onClick={(e) => {
                    e.stopPropagation()
                    setIndex((i) => (i - 1 + validImages.length) % validImages.length)
                  }}
                  className="absolute left-3 z-20 w-10 h-10 rounded-full bg-white/14 hover:bg-white/22 text-white flex items-center justify-center active:scale-95"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="下一张"
                  onClick={(e) => {
                    e.stopPropagation()
                    setIndex((i) => (i + 1) % validImages.length)
                  }}
                  className="absolute right-3 z-20 w-10 h-10 rounded-full bg-white/14 hover:bg-white/22 text-white flex items-center justify-center active:scale-95"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            <div className="relative flex items-center justify-center max-w-full max-h-full">
              <img
                src={displayedSrc}
                alt={alt}
                draggable={false}
                onLoad={(e) => {
                  if (peekingOriginal) return
                  const img = e.currentTarget
                  const recorded = recordImageDimensions(
                    currentUrl,
                    img.naturalWidth,
                    img.naturalHeight,
                  )
                  if (recorded) setDims(recorded)
                }}
                onClick={(e) => {
                  e.stopPropagation()
                  const now = Date.now()
                  if (now - lastTapRef.current < 280) {
                    toggleZoom()
                    lastTapRef.current = 0
                    return
                  }
                  lastTapRef.current = now
                }}
                onPointerDown={(e) => {
                  if (scale <= 1.02) return
                  e.stopPropagation()
                  e.currentTarget.setPointerCapture(e.pointerId)
                  dragStartRef.current = {
                    pointerId: e.pointerId,
                    startX: e.clientX,
                    startY: e.clientY,
                    originX: offset.x,
                    originY: offset.y,
                  }
                }}
                onPointerMove={(e) => {
                  const drag = dragStartRef.current
                  if (!drag || drag.pointerId !== e.pointerId || scale <= 1.02) return
                  const dx = e.clientX - drag.startX
                  const dy = e.clientY - drag.startY
                  const maxPan = 220 * (scale - 1)
                  setOffset({
                    x: clamp(drag.originX + dx, -maxPan, maxPan),
                    y: clamp(drag.originY + dy, -maxPan, maxPan),
                  })
                }}
                onPointerUp={(e) => {
                  if (dragStartRef.current?.pointerId === e.pointerId) {
                    dragStartRef.current = null
                  }
                }}
                style={{
                  transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
                  transition:
                    dragStartRef.current || pinchStartRef.current
                      ? 'none'
                      : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className={`max-w-full max-h-[72dvh] object-contain rounded-[14px] shadow-2xl ${
                  scale > 1.05 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
                }`}
              />

              {peekingOriginal && (
                <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md text-[12px] font-semibold text-white pointer-events-none">
                  参考原图
                </span>
              )}
            </div>

            {/* Hold-to-peek Original Pill (only when 1 reference image exists & unzoomed) */}
            {canCompare && scale <= 1.02 && (
              <button
                type="button"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  setPeekingOriginal(true)
                }}
                onPointerUp={() => setPeekingOriginal(false)}
                onPointerLeave={() => setPeekingOriginal(false)}
                onPointerCancel={() => setPeekingOriginal(false)}
                className="absolute bottom-3 right-4 z-20 h-8 px-3 rounded-full bg-black/60 backdrop-blur-md border border-white/18 text-white text-[12px] font-medium flex items-center gap-1.5 active:scale-95"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>按住看原图</span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Multi-Output Thumbnail Strip (when batch has 2..4 images) */}
      {validImages.length > 1 && !compareMode && (
        <div
          className="shrink-0 flex items-center justify-center gap-2 pb-2 z-20"
          onClick={(e) => e.stopPropagation()}
        >
          {validImages.map((imgUrl, idx) => {
            const active = idx === safeIdx
            return (
              <button
                key={`${imgUrl}-${idx}`}
                type="button"
                onClick={() => setIndex(idx)}
                className={`w-11 h-11 rounded-[10px] overflow-hidden border-2 transition-all press-scale ${
                  active
                    ? 'border-white scale-105 opacity-100'
                    : 'border-transparent opacity-50 hover:opacity-80'
                }`}
              >
                <img
                  src={imgUrl}
                  alt={`第 ${idx + 1} 张`}
                  className="w-full h-full object-cover"
                />
              </button>
            )
          })}
        </div>
      )}

      {/* Bottom Action Bar */}
      {(allowDownload || (secondaryLabel && onSecondaryAction) || (actionLabel && onAction)) && (
        <footer
          className="shrink-0 px-4 pt-2 flex items-center justify-center gap-2.5 z-20"
          style={{ paddingBottom: 'max(20px, var(--safe-bottom))' }}
          onClick={(e) => e.stopPropagation()}
        >
          {secondaryLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={() => {
                onClose()
                onSecondaryAction(currentUrl, safeIdx)
              }}
              className="h-11 px-4 rounded-full bg-white/14 hover:bg-white/22 border border-white/15 text-white text-[13px] font-semibold flex items-center gap-1.5 press-scale"
            >
              <span>{secondaryLabel}</span>
            </button>
          )}
          {allowDownload && (
            <button
              type="button"
              onClick={handleDownload}
              className="h-11 px-4 rounded-full bg-white/14 hover:bg-white/22 border border-white/15 text-white text-[13px] font-semibold flex items-center gap-1.5 press-scale"
            >
              <Download className="w-4 h-4" />
              <span>保存原图</span>
            </button>
          )}
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={() => {
                onClose()
                onAction(currentUrl, safeIdx)
              }}
              className="h-11 px-5 rounded-full bg-white text-[#121212] text-[14px] font-semibold flex items-center gap-1.5 shadow-lg press-scale"
            >
              <span>{actionLabel}</span>
            </button>
          )}
        </footer>
      )}
    </div>,
    document.body,
  )
}

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Download, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
import { buildFileDownloadUrl } from '../lib/api'
import {
  formatRatioLabel,
  getCachedImageDimensions,
  recordImageDimensions,
  type ImageDimensions,
} from '../lib/imageRatioCache'

export interface ImageLightboxProps {
  open: boolean
  images: string[]
  initialIndex?: number
  alt?: string
  onClose: () => void
  actionLabel?: string
  onAction?: () => void
  allowDownload?: boolean
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

export function ImageLightbox({
  open,
  images,
  initialIndex = 0,
  alt = '图片预览',
  onClose,
  actionLabel,
  onAction,
  allowDownload = true,
}: ImageLightboxProps) {
  const validImages = images.filter(Boolean)
  const [index, setIndex] = useState(initialIndex)
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dims, setDims] = useState<ImageDimensions | null>(null)

  const lastTapRef = useRef(0)
  const dragStartRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
    moved: boolean
  } | null>(null)
  const pinchStartRef = useRef<{
    dist: number
    baseScale: number
  } | null>(null)

  const currentUrl = validImages[clamp(index, 0, Math.max(0, validImages.length - 1))] || ''

  useEffect(() => {
    if (!open) return
    setIndex(clamp(initialIndex, 0, Math.max(0, validImages.length - 1)))
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }, [open, initialIndex, validImages.length])

  useEffect(() => {
    if (!open) return
    setScale(1)
    setOffset({ x: 0, y: 0 })
    setDims(getCachedImageDimensions(currentUrl) || null)
  }, [open, currentUrl])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowLeft' && validImages.length > 1) {
        setIndex((i) => (i - 1 + validImages.length) % validImages.length)
      } else if (e.key === 'ArrowRight' && validImages.length > 1) {
        setIndex((i) => (i + 1) % validImages.length)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose, validImages.length])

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
    const filename = `guangxia-preview-${Date.now()}.jpg`
    const downloadUrl = buildFileDownloadUrl(currentUrl, filename)
    const link = document.createElement('a')
    link.href = downloadUrl
    link.download = filename
    link.click()
  }

  const ratioTag = dims ? formatRatioLabel(dims.width, dims.height) : ''

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-[80] bg-[#0B0B0C]/96 backdrop-blur-xl flex flex-col select-none anim-scrim-in"
      onClick={() => {
        if (scale <= 1.02) onClose()
      }}
    >
      {/* Top Darkroom Header */}
      <header
        className="shrink-0 px-4 pb-2.5 flex items-center justify-between gap-3 z-20"
        style={{ paddingTop: 'max(14px, var(--safe-top))' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 min-w-0">
          {validImages.length > 1 && (
            <span className="h-8 px-3 rounded-full bg-white/12 text-white text-[12px] font-semibold font-mono-num flex items-center">
              {index + 1} / {validImages.length}
            </span>
          )}
          {dims && (
            <span className="h-8 px-3 rounded-full bg-white/10 text-white/85 text-[12px] font-medium font-mono-num flex items-center gap-1.5">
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

        <div className="flex items-center gap-2 shrink-0">
          {scale > 1.05 && (
            <button
              type="button"
              aria-label="重置缩放"
              onClick={resetZoom}
              className="w-10 h-10 rounded-full bg-white/12 hover:bg-white/20 text-white flex items-center justify-center active:scale-95 transition"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            aria-label={scale > 1.05 ? '缩小画面' : '放大画面'}
            onClick={toggleZoom}
            className="w-10 h-10 rounded-full bg-white/12 hover:bg-white/20 text-white flex items-center justify-center active:scale-95 transition"
          >
            {scale > 1.05 ? (
              <ZoomOut className="w-[18px] h-[18px]" />
            ) : (
              <ZoomIn className="w-[18px] h-[18px]" />
            )}
          </button>
          <button
            type="button"
            aria-label="关闭预览"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white/16 hover:bg-white/24 text-white flex items-center justify-center active:scale-95 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Interactive Zoom & Pan Stage */}
      <div
        className="flex-1 min-h-0 relative flex items-center justify-center overflow-hidden px-3 py-2 touch-none"
        onTouchStart={(e) => {
          if (e.touches.length === 2) {
            const dx = e.touches[0].clientX - e.touches[1].clientX
            const dy = e.touches[0].clientY - e.touches[1].clientY
            pinchStartRef.current = {
              dist: Math.hypot(dx, dy) || 1,
              baseScale: scale,
            }
          }
        }}
        onTouchMove={(e) => {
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
        onTouchEnd={() => {
          pinchStartRef.current = null
        }}
      >
        {validImages.length > 1 && scale <= 1.02 && (
          <>
            <button
              type="button"
              aria-label="上一张"
              onClick={(e) => {
                e.stopPropagation()
                setIndex((i) => (i - 1 + validImages.length) % validImages.length)
              }}
              className="absolute left-3 z-20 w-10 h-10 rounded-full bg-white/14 text-white flex items-center justify-center active:scale-95"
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
              className="absolute right-3 z-20 w-10 h-10 rounded-full bg-white/14 text-white flex items-center justify-center active:scale-95"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        <img
          src={currentUrl}
          alt={alt}
          draggable={false}
          onLoad={(e) => {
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
              moved: false,
            }
          }}
          onPointerMove={(e) => {
            const drag = dragStartRef.current
            if (!drag || drag.pointerId !== e.pointerId || scale <= 1.02) return
            const dx = e.clientX - drag.startX
            const dy = e.clientY - drag.startY
            if (Math.abs(dx) > 4 || Math.abs(dy) > 4) drag.moved = true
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
            transition: dragStartRef.current || pinchStartRef.current
              ? 'none'
              : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className={`max-w-full max-h-full object-contain rounded-[14px] shadow-2xl ${
            scale > 1.05 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
          }`}
        />
      </div>

      {/* Bottom Action Bar */}
      {(allowDownload || (actionLabel && onAction)) && (
        <footer
          className="shrink-0 px-5 pt-2 flex items-center justify-center gap-3 z-20"
          style={{ paddingBottom: 'max(20px, var(--safe-bottom))' }}
          onClick={(e) => e.stopPropagation()}
        >
          {allowDownload && (
            <button
              type="button"
              onClick={handleDownload}
              className="h-11 px-5 rounded-full bg-white/14 hover:bg-white/20 border border-white/15 text-white text-[13px] font-semibold flex items-center gap-2 press-scale"
            >
              <Download className="w-4 h-4" />
              <span>保存图片</span>
            </button>
          )}
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={() => {
                onClose()
                onAction()
              }}
              className="h-11 px-6 rounded-full bg-white text-[#121212] text-[14px] font-semibold flex items-center gap-2 shadow-lg press-scale"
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

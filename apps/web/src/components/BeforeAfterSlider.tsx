import { useEffect, useRef, useState } from 'react'
import { MoveHorizontal } from 'lucide-react'
import { recordImageDimensions } from '../lib/imageRatioCache'

interface BeforeAfterSliderProps {
  originalUrl: string
  resultUrl: string
  darkStage?: boolean
}

export function BeforeAfterSlider({
  originalUrl,
  resultUrl,
  darkStage = false,
}: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [split, setSplit] = useState(50)

  useEffect(() => {
    const t1 = window.setTimeout(() => setSplit(42), 160)
    const t2 = window.setTimeout(() => setSplit(50), 440)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [originalUrl, resultUrl])

  const updateFromClientX = (clientX: number) => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    const pct = ((clientX - rect.left) / rect.width) * 100
    setSplit(Math.max(4, Math.min(96, pct)))
  }

  return (
    <div className="w-full h-full flex items-center justify-center overflow-hidden">
      <div
        ref={containerRef}
        role="slider"
        aria-label="原图与成片滑动对比"
        aria-valuemin={4}
        aria-valuemax={96}
        aria-valuenow={Math.round(split)}
        tabIndex={0}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setSplit((s) => Math.max(4, s - 4))
          if (e.key === 'ArrowRight') setSplit((s) => Math.min(96, s + 4))
        }}
        onPointerDown={(e) => {
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          updateFromClientX(e.clientX)
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1 || e.pointerType === 'touch') {
            updateFromClientX(e.clientX)
          }
        }}
        className={`relative inline-flex max-w-full max-h-full rounded-[20px] overflow-hidden touch-none cursor-ew-resize select-none ${
          darkStage
            ? 'border border-white/15 shadow-2xl bg-black/40'
            : 'border border-[var(--border-subtle)] shadow-[var(--shadow-card)] bg-[var(--bg-recessed)]'
        }`}
      >
        {/* Base Layer: Generated Result defines exact uncropped frame */}
        <img
          src={resultUrl}
          alt="成片"
          draggable={false}
          onLoad={(e) => {
            const img = e.currentTarget
            recordImageDimensions(
              resultUrl,
              img.naturalWidth,
              img.naturalHeight,
            )
          }}
          className="w-auto h-auto max-w-full max-h-[68dvh] object-contain block pointer-events-none"
        />

        {/* Clipped Overlay Layer: Original Reference matched to exact frame */}
        <div
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
        >
          <img
            src={originalUrl}
            alt="参考原图"
            draggable={false}
            className="w-full h-full object-cover object-center block"
          />
        </div>

        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/62 backdrop-blur-md text-[12px] font-medium text-white pointer-events-none">
          原图
        </span>
        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/62 backdrop-blur-md text-[12px] font-medium text-white flex items-center gap-1.5 pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-white" />
          成片
        </span>

        {/* Divider Line & Handle */}
        <div
          style={{ left: `${split}%` }}
          className="absolute top-0 bottom-0 -translate-x-1/2 flex items-center justify-center pointer-events-none"
        >
          <div className="w-[1.5px] h-full bg-white/95 shadow-[0_0_8px_rgba(0,0,0,0.45)]" />
          <div className="absolute w-10 h-10 rounded-full bg-[var(--obsidian)] text-white shadow-lg flex items-center justify-center border-2 border-white">
            <MoveHorizontal size={16} />
          </div>
        </div>
      </div>
    </div>
  )
}

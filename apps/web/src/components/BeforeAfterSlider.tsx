import { useEffect, useRef, useState } from 'react'
import { MoveHorizontal } from 'lucide-react'
import {
  getCachedImageRatio,
  recordImageDimensions,
} from '../lib/imageRatioCache'

interface BeforeAfterSliderProps {
  originalUrl: string
  resultUrl: string
}

export function BeforeAfterSlider({
  originalUrl,
  resultUrl,
}: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [split, setSplit] = useState(52)
  const [ratio, setRatio] = useState<number | undefined>(() =>
    getCachedImageRatio(resultUrl),
  )

  useEffect(() => {
    setRatio(getCachedImageRatio(resultUrl))
    const t1 = window.setTimeout(() => setSplit(42), 180)
    const t2 = window.setTimeout(() => setSplit(52), 480)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [originalUrl, resultUrl])

  const updateFromClientX = (clientX: number) => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const pct = ((clientX - rect.left) / rect.width) * 100
    setSplit(Math.max(6, Math.min(94, pct)))
  }

  return (
    <div className="w-full h-full flex items-center justify-center">
      <div
        ref={containerRef}
        style={ratio ? { aspectRatio: `${ratio}` } : undefined}
        className={`relative max-w-full max-h-full rounded-[22px] overflow-hidden bg-[var(--bg-recessed)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] ${
          ratio ? 'h-full w-auto' : 'w-full h-full'
        }`}
      >
        <img
          src={resultUrl}
          alt="AI 成片"
          onLoad={(e) => {
            const img = e.currentTarget
            const rec = recordImageDimensions(
              resultUrl,
              img.naturalWidth,
              img.naturalHeight,
            )
            if (rec) setRatio(rec.ratio)
          }}
          className="w-full h-full object-contain block"
        />

        <div
          className="absolute inset-0 overflow-hidden pointer-events-none select-none bg-[var(--bg-recessed)]"
          style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
        >
          <img
            src={originalUrl}
            alt="参考原图"
            draggable={false}
            className="w-full h-full object-cover object-top"
          />
        </div>

        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-xs text-[12px] font-medium text-white pointer-events-none">
          原图
        </span>
        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-xs text-[12px] font-medium text-white flex items-center gap-1.5 pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-white" />
          成片
        </span>

        <div
          role="slider"
          aria-label="对比滑块"
          aria-valuemin={6}
          aria-valuemax={94}
          aria-valuenow={Math.round(split)}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') setSplit((s) => Math.max(6, s - 4))
            if (e.key === 'ArrowRight') setSplit((s) => Math.min(94, s + 4))
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            updateFromClientX(e.clientX)
          }}
          onPointerMove={(e) => {
            if (e.buttons === 1 || e.pointerType === 'touch') {
              updateFromClientX(e.clientX)
            }
          }}
          style={{ left: `${split}%` }}
          className="absolute top-0 bottom-0 -translate-x-1/2 w-12 flex items-center justify-center touch-none cursor-ew-resize select-none"
        >
          <div className="w-0.5 h-full bg-white/95 shadow-[0_0_8px_rgba(0,0,0,0.35)] pointer-events-none" />
          <div className="absolute w-10 h-10 rounded-full bg-[var(--obsidian)] text-white shadow-lg flex items-center justify-center border-2 border-white pointer-events-none">
            <MoveHorizontal size={17} />
          </div>
        </div>
      </div>
    </div>
  )
}

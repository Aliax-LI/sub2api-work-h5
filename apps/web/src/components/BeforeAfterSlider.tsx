import { useEffect, useRef, useState } from 'react'
import { MoveHorizontal } from 'lucide-react'

interface BeforeAfterSliderProps {
  originalUrl: string
  resultUrl: string
}

export function BeforeAfterSlider({ originalUrl, resultUrl }: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [split, setSplit] = useState(52)

  // 首次呈现时轻推一次滑块，直观暗示可横向对比
  useEffect(() => {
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
    setSplit(Math.max(8, Math.min(92, pct)))
  }

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full rounded-[22px] overflow-hidden bg-[var(--bg-recessed)] border border-[var(--border-subtle)]"
    >
      {/* 底层为 AI 成片：保留原生触摸与长按存储能力 */}
      <img
        src={resultUrl}
        alt="AI 成片"
        className="w-full h-full object-cover"
      />

      {/* 左侧裁切层为原始参考图，不拦截触摸事件 */}
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none select-none"
        style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
      >
        <img
          src={originalUrl}
          alt="参考原图"
          draggable={false}
          className="w-full h-full object-cover"
        />
      </div>

      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-xs text-[12px] font-medium text-white pointer-events-none">
        原图
      </span>
      <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-xs text-[12px] font-medium text-white flex items-center gap-1.5 pointer-events-none">
        <span className="w-2 h-2 rounded-full bg-[#ff6c4e]" />
        成片
      </span>

      {/* 仅 48px 竖向拖动轨响应横向拖拽 */}
      <div
        role="slider"
        aria-label="对比滑块"
        aria-valuemin={8}
        aria-valuemax={92}
        aria-valuenow={Math.round(split)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setSplit((s) => Math.max(8, s - 4))
          if (e.key === 'ArrowRight') setSplit((s) => Math.min(92, s + 4))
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
        <div className="absolute w-11 h-11 rounded-full bg-[var(--accent)] text-white shadow-lg flex items-center justify-center border-2 border-white pointer-events-none">
          <MoveHorizontal size={18} />
        </div>
      </div>
    </div>
  )
}

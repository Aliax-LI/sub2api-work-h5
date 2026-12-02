import { useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface BottomSheetProps {
  open: boolean
  onClose: () => void
  title?: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  maxHeightClass?: string
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxHeightClass = 'max-h-[88dvh]',
}: BottomSheetProps) {
  const [rendered, setRendered] = useState(open)
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    if (open) {
      setRendered(true)
      setClosing(false)
      return
    }
    if (!rendered) return
    setClosing(true)
    const timer = window.setTimeout(() => {
      setRendered(false)
      setClosing(false)
    }, 180)
    return () => window.clearTimeout(timer)
  }, [open, rendered])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!rendered) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center max-w-[430px] mx-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title || '面板'}
    >
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-[rgba(20,21,26,0.42)] backdrop-blur-[2px] transition-opacity duration-200 ${
          closing ? 'opacity-0' : 'anim-scrim-in opacity-100'
        }`}
      />
      <div
        className={`relative z-10 w-full bg-[var(--bg-surface)] rounded-t-[26px] border-t border-[var(--border-subtle)] shadow-[var(--shadow-float)] flex flex-col ${maxHeightClass} transition-all duration-200 ease-[var(--ease-out-expo)] ${
          closing ? 'translate-y-6 opacity-0' : 'anim-sheet-up translate-y-0 opacity-100'
        }`}
      >
        <div className="pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[rgba(20,21,26,0.16)]" />
        </div>

        {(title || subtitle) && (
          <div className="px-5 pt-1 pb-3 flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] shrink-0">
            <div className="min-w-0">
              {title && (
                <h2 className="text-[17px] font-semibold text-[var(--ink-primary)] tracking-tight">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="w-11 h-11 -mr-2 -mt-1.5 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)] press-scale shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 no-scrollbar">{children}</div>

        {footer && (
          <div className="shrink-0 px-5 pt-3 pb-[calc(14px+var(--safe-bottom))] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {footer}
          </div>
        )}
        {!footer && <div className="shrink-0 h-[calc(10px+var(--safe-bottom))]" />}
      </div>
    </div>
  )
}

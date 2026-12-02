import type { ReactNode } from 'react'

export interface SegmentOption<T extends string> {
  value: T
  label: string
  dot?: boolean
  icon?: ReactNode
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  fullWidth?: boolean
  size?: 'sm' | 'md'
  ariaLabel?: string
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  fullWidth = false,
  size = 'md',
  ariaLabel,
}: SegmentedControlProps<T>) {
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )

  const trackHeight = size === 'sm' ? 'h-10' : 'h-11'
  const thumbInset = size === 'sm' ? 'top-1 bottom-1' : 'top-1 bottom-1'

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`relative grid grid-flow-col auto-cols-fr p-1 rounded-full bg-[var(--bg-recessed)] border border-[var(--border-subtle)] ${trackHeight} ${
        fullWidth ? 'w-full' : 'min-w-[164px]'
      }`}
    >
      <div
        aria-hidden="true"
        className={`absolute left-1 ${thumbInset} rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] transition-transform duration-200 ease-[var(--ease-out-expo)] pointer-events-none`}
        style={{
          width: `calc((100% - 8px) / ${options.length})`,
          transform: `translateX(${activeIdx * 100}%)`,
        }}
      />
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 flex items-center justify-center gap-1.5 px-3 rounded-full text-[13px] font-semibold whitespace-nowrap transition-colors duration-150 ${
              active
                ? 'text-[var(--ink-primary)]'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            {opt.dot && (
              <span
                className={`w-1.5 h-1.5 rounded-full transition-all duration-200 ${
                  active
                    ? 'bg-[var(--accent)] scale-100 opacity-100'
                    : 'bg-transparent scale-0 opacity-0 w-0 -mr-1.5'
                }`}
              />
            )}
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}

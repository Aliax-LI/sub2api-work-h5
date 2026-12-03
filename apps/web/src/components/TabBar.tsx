import { useLocation, useNavigate } from 'react-router-dom'
import { Compass, Sparkles, User } from 'lucide-react'

const TABS = [
  { to: '/', label: '创作', icon: Sparkles },
  { to: '/inspiration', label: '灵感', icon: Compass },
  { to: '/profile', label: '我的', icon: User },
] as const

export function TabBar() {
  const location = useLocation()
  const navigate = useNavigate()

  return (
    <nav
      aria-label="主导航"
      className="app-tabbar shrink-0 glass-bar border-t border-[var(--border-subtle)]"
      style={{ paddingBottom: 'max(6px, var(--safe-bottom))' }}
    >
      <div className="grid grid-cols-3 h-[56px]">
        {TABS.map((tab) => {
          const active =
            tab.to === '/'
              ? location.pathname === '/'
              : location.pathname.startsWith(tab.to)
          const Icon = tab.icon

          return (
            <button
              key={tab.to}
              type="button"
              onClick={() => navigate(tab.to)}
              className={`flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 press-scale ${
                active
                  ? 'text-[var(--ink-primary)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]'
              }`}
            >
              <Icon
                className="w-[21px] h-[21px] transition-transform duration-200"
                strokeWidth={active ? 2.3 : 1.75}
              />
              <span className="text-[12px] font-semibold tracking-tight leading-none">
                {tab.label}
              </span>
              <span
                aria-hidden="true"
                className={`mt-0.5 h-[3px] rounded-full transition-all duration-200 ease-[var(--ease-out-expo)] ${
                  active ? 'w-4 bg-[var(--obsidian)] opacity-100' : 'w-0 opacity-0'
                }`}
              />
            </button>
          )
        })}
      </div>
    </nav>
  )
}

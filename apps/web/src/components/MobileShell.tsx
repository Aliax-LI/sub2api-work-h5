import { useEffect, useRef, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { SessionDrawer } from './SessionDrawer'
import { PwaGuideSheet } from './PwaGuideSheet'
import { PublishToSquareSheet } from './PublishToSquareSheet'

export function MobileShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const {
    toast,
    dismissToast,
    bootstrapApp,
    resumePendingTasks,
    authRedirectCounter,
  } = useAppStore()
  const lastRedirectRef = useRef(authRedirectCounter)

  useEffect(() => {
    void bootstrapApp()

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        resumePendingTasks()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [bootstrapApp, resumePendingTasks])

  useEffect(() => {
    if (authRedirectCounter > lastRedirectRef.current) {
      lastRedirectRef.current = authRedirectCounter
      if (location.pathname !== '/auth') {
        navigate('/auth?mode=login')
      }
    }
  }, [authRedirectCounter, location.pathname, navigate])

  return (
    <div className="app-viewport">
      {children}
      <SessionDrawer />
      <PwaGuideSheet />
      <PublishToSquareSheet />

      {toast && (
        <div
          key={toast.id}
          role="status"
          className={`absolute top-16 left-1/2 -translate-x-1/2 z-[60] max-w-[90%] px-4 py-2.5 rounded-full text-[13px] font-semibold shadow-[var(--shadow-float)] flex items-center gap-3 anim-pop-up ${
            toast.tone === 'danger'
              ? 'bg-[var(--status-danger)] text-white'
              : 'bg-[var(--obsidian)] text-white'
          }`}
        >
          <span className="truncate">{toast.text}</span>
          {toast.undoLabel && toast.onUndo && (
            <button
              type="button"
              onClick={() => {
                toast.onUndo?.()
                dismissToast()
              }}
              className="text-[13px] font-semibold text-[#E6C57B] shrink-0 active:opacity-80"
            >
              {toast.undoLabel}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

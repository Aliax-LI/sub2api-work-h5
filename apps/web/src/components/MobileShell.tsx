import { useEffect, useRef, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAppStore } from '../stores/useAppStore'
import { SessionDrawer } from './SessionDrawer'
import { PwaGuideSheet } from './PwaGuideSheet'
import { PublishToSquareSheet } from './PublishToSquareSheet'

const NON_TEXT_INPUT_TYPES = new Set([
  'file',
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'range',
  'color',
  'hidden',
  'image',
])

function isTextEntryElement(el: Element | null): boolean {
  if (!el) return false
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled
  if (el instanceof HTMLInputElement) {
    if (el.readOnly || el.disabled) return false
    return !NON_TEXT_INPUT_TYPES.has((el.type || 'text').toLowerCase())
  }
  return (el as HTMLElement).isContentEditable === true
}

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
  const viewportRef = useRef<HTMLDivElement | null>(null)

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

  // Track mobile soft keyboard & visualViewport so bottom TabBar never rides up above the keyboard
  useEffect(() => {
    let baselineHeight = Math.max(
      window.innerHeight,
      window.visualViewport?.height || 0,
    )
    let lastWidth = window.innerWidth
    let openingGraceUntil = 0
    let graceTimer: number | undefined
    let blurTimer: number | undefined

    const isMobileTouchEnv = () =>
      window.innerWidth <= 480 ||
      window.matchMedia('(pointer: coarse) and (max-width: 768px)').matches

    const syncViewportState = () => {
      const el = viewportRef.current
      if (!el) return

      if (!isMobileTouchEnv()) {
        el.style.removeProperty('--app-vvh')
        el.style.removeProperty('--app-vv-top')
        el.removeAttribute('data-keyboard-open')
        return
      }

      const vv = window.visualViewport
      const curW = vv ? vv.width : window.innerWidth
      const curH = vv ? vv.height : window.innerHeight
      const offsetTop = vv ? Math.max(0, vv.offsetTop) : 0

      if (Math.abs(curW - lastWidth) > 48) {
        lastWidth = curW
        baselineHeight = curH
      } else if (
        !isTextEntryElement(document.activeElement) ||
        curH > baselineHeight
      ) {
        baselineHeight = Math.max(baselineHeight, curH)
      }

      const heightDrop = baselineHeight - curH
      const keyboardOpen =
        heightDrop > 115 ||
        (isTextEntryElement(document.activeElement) &&
          Date.now() < openingGraceUntil)

      el.style.setProperty('--app-vvh', `${Math.round(curH)}px`)
      el.style.setProperty('--app-vv-top', `${Math.round(offsetTop)}px`)

      if (keyboardOpen) {
        el.setAttribute('data-keyboard-open', 'true')
        if (window.scrollY !== 0) {
          window.scrollTo(0, 0)
        }
      } else {
        el.removeAttribute('data-keyboard-open')
      }
    }

    const triggerGraceIfEditable = (target: EventTarget | null) => {
      if (!isMobileTouchEnv()) return
      if (!(target instanceof Element) || !isTextEntryElement(target)) return
      openingGraceUntil = Date.now() + 420
      syncViewportState()
      window.clearTimeout(graceTimer)
      graceTimer = window.setTimeout(syncViewportState, 430)
    }

    const onFocusIn = (e: FocusEvent) => {
      window.clearTimeout(blurTimer)
      triggerGraceIfEditable(e.target)
    }

    const onFocusOut = () => {
      window.clearTimeout(blurTimer)
      blurTimer = window.setTimeout(() => {
        if (!isTextEntryElement(document.activeElement)) {
          openingGraceUntil = 0
        }
        syncViewportState()
      }, 60)
    }

    const onClick = (e: MouseEvent) => {
      if (e.target === document.activeElement) {
        triggerGraceIfEditable(e.target)
      }
    }

    syncViewportState()

    const vv = window.visualViewport
    vv?.addEventListener('resize', syncViewportState)
    vv?.addEventListener('scroll', syncViewportState)
    window.addEventListener('resize', syncViewportState)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    document.addEventListener('click', onClick, true)

    return () => {
      window.clearTimeout(graceTimer)
      window.clearTimeout(blurTimer)
      vv?.removeEventListener('resize', syncViewportState)
      vv?.removeEventListener('scroll', syncViewportState)
      window.removeEventListener('resize', syncViewportState)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('click', onClick, true)
    }
  }, [])

  useEffect(() => {
    if (authRedirectCounter > lastRedirectRef.current) {
      lastRedirectRef.current = authRedirectCounter
      if (location.pathname !== '/auth') {
        navigate('/auth?mode=login')
      }
    }
  }, [authRedirectCounter, location.pathname, navigate])

  return (
    <div ref={viewportRef} className="app-viewport">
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

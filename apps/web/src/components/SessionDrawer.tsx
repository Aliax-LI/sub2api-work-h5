import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MessageSquareText, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { useAppStore } from '../stores/useAppStore'

export function SessionDrawer() {
  const navigate = useNavigate()
  const {
    drawerOpen,
    setDrawerOpen,
    sessions,
    activeSessionId,
    selectSession,
    createSession,
    deleteSession,
    user,
    account,
  } = useAppStore()

  const [rendered, setRendered] = useState(drawerOpen)
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    if (drawerOpen) {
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
  }, [drawerOpen, rendered])

  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen, setDrawerOpen])

  if (!rendered) return null

  return (
    <div
      className="fixed inset-0 z-50 flex max-w-[430px] mx-auto"
      role="dialog"
      aria-modal="true"
      aria-label="创作记录"
    >
      <div
        onClick={() => setDrawerOpen(false)}
        className={`absolute inset-0 bg-[rgba(20,21,26,0.4)] backdrop-blur-[2px] transition-opacity duration-200 ${
          closing ? 'opacity-0' : 'anim-scrim-in opacity-100'
        }`}
      />

      <aside
        className={`relative z-10 w-[82%] max-w-[320px] h-full bg-[var(--bg-surface)] shadow-[var(--shadow-float)] border-r border-[var(--border-subtle)] flex flex-col transition-transform duration-200 ease-[var(--ease-out-expo)] ${
          closing ? '-translate-x-full' : 'anim-drawer-in translate-x-0'
        }`}
      >
        {/* User & Credits Header */}
        <div className="px-4 pt-4 pb-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false)
              navigate('/credits')
            }}
            className="flex items-center gap-2.5 min-w-0 text-left press-scale"
          >
            <img
              src={user.avatarUrl}
              alt={user.nickname}
              className="w-10 h-10 rounded-full object-cover object-top border border-[var(--border-subtle)] bg-[var(--bg-recessed)] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-[var(--ink-primary)] truncate">
                {user.nickname}
              </p>
              <p className="text-[12px] text-[var(--ink-muted)] font-mono-num">
                可用积分 {account.creditsBalance.toFixed(2)}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="关闭抽屉"
            className="w-11 h-11 -mr-2 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-recessed)] press-scale shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* New Session Buttons */}
        <div className="px-4 py-3 grid grid-cols-2 gap-2 border-b border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => {
              createSession('image')
              navigate('/')
            }}
            className="h-11 rounded-[12px] bg-[var(--obsidian)] text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 press-scale"
          >
            <Plus className="w-4 h-4" />
            <span>新画图</span>
          </button>
          <button
            type="button"
            onClick={() => {
              createSession('assistant')
              navigate('/')
            }}
            className="h-11 rounded-[12px] bg-[var(--bg-recessed)] text-[var(--ink-primary)] text-[13px] font-semibold flex items-center justify-center gap-1.5 press-scale"
          >
            <MessageSquareText className="w-4 h-4" />
            <span>新助手</span>
          </button>
        </div>

        {/* Sessions List */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-1.5 no-scrollbar">
          {sessions.filter((s) => s.messages.length > 0 || s.messageCount > 0).length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-[13px] font-medium text-[var(--ink-muted)]">
                暂无历史创作会话
              </p>
            </div>
          ) : (
            sessions
              .filter((s) => s.messages.length > 0 || s.messageCount > 0)
              .map((sess) => {
                const active = sess.id === activeSessionId
                return (
                  <div
                    key={sess.id}
                    className={`group rounded-[16px] p-2 flex items-center gap-2.5 border transition-colors ${
                      active
                        ? 'bg-[var(--bg-recessed)] border-[rgba(20,21,26,0.12)]'
                        : 'bg-transparent border-transparent hover:bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        selectSession(sess.id)
                        navigate('/')
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
                    >
                      {sess.coverUrl ? (
                        <img
                          src={sess.coverUrl}
                          alt={sess.title}
                          className="w-11 h-11 rounded-[12px] object-cover object-top shrink-0 bg-[var(--bg-recessed)]"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-[12px] bg-[var(--bg-recessed)] text-[var(--ink-secondary)] flex items-center justify-center shrink-0">
                          {sess.kind === 'image' ? (
                            <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                          ) : (
                            <MessageSquareText className="w-4 h-4" />
                          )}
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-semibold text-[var(--ink-primary)] truncate">
                          {sess.title}
                        </p>
                        <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                          {sess.kind === 'image' ? '画图' : '助手'} · {sess.updatedAt}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteSession(sess.id)}
                      aria-label={`删除会话 ${sess.title}`}
                      className="w-10 h-10 -mr-1 rounded-full flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--status-danger)] hover:bg-white/70 shrink-0 press-scale"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )
              })
          )}
        </div>
      </aside>
    </div>
  )
}

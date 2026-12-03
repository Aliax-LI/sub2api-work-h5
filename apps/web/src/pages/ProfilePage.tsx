import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ChevronRight,
  Globe,
  LogIn,
  ReceiptText,
  Send,
  Settings,
  Smartphone,
  Trash2,
  Wallet,
} from 'lucide-react'
import { useAppStore } from '../stores/useAppStore'
import { TabBar } from '../components/TabBar'

type ProfileTab = 'works' | 'published' | 'favorites'

export function ProfilePage() {
  const navigate = useNavigate()
  const {
    loggedIn,
    user,
    account,
    works,
    myPublishedPosts,
    inspirationItems,
    favoritedItemsList,
    setPwaSheetOpen,
    openPublishSheet,
    deleteWork,
  } = useAppStore()

  const [tab, setTab] = useState<ProfileTab>('works')
  const [manageMode, setManageMode] = useState(false)

  const publishedItems = useMemo(() => {
    const map = new Map<string, (typeof inspirationItems)[number]>()
    for (const it of myPublishedPosts) map.set(it.id, it)
    for (const it of inspirationItems) {
      if (it.source === 'community' && it.isMine) map.set(it.id, it)
    }
    return Array.from(map.values())
  }, [myPublishedPosts, inspirationItems])
  const favoritedItems = useMemo(() => {
    const map = new Map<string, (typeof inspirationItems)[number]>()
    for (const it of favoritedItemsList) map.set(it.id, it)
    for (const it of inspirationItems) {
      if (it.favorited) map.set(it.id, it)
      else map.delete(it.id)
    }
    return Array.from(map.values())
  }, [favoritedItemsList, inspirationItems])

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)]">
      {/* 顶栏 */}
      <header
        className="shrink-0 px-4 pb-2 flex items-center justify-between"
        style={{ paddingTop: 'max(12px, var(--safe-top))' }}
      >
        {loggedIn ? (
          <button
            type="button"
            onClick={() => navigate('/profile/edit')}
            className="flex items-center gap-3 min-w-0 text-left flex-1 py-1"
          >
            <img
              src={user.avatarUrl}
              alt={user.nickname}
              className="w-13 h-13 rounded-full object-cover object-top border border-[var(--border-strong)] shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-[18px] font-bold text-[var(--ink-primary)] truncate">
                  {user.nickname}
                </span>
                <ChevronRight size={16} className="text-[var(--ink-muted)] shrink-0" />
              </div>
              <p className="text-[12px] text-[var(--ink-secondary)] mt-0.5 truncate">
                {user.bio || user.email}
              </p>
            </div>
          </button>
        ) : (
          <h1 className="text-[20px] font-bold text-[var(--ink-primary)]">我的</h1>
        )}

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            aria-label="添加到主屏幕"
            onClick={() => setPwaSheetOpen(true)}
            className="w-11 h-11 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-primary)] active:scale-95"
          >
            <Smartphone size={18} />
          </button>
          <button
            type="button"
            aria-label="设置"
            onClick={() => navigate('/settings')}
            className="w-11 h-11 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-primary)] active:scale-95"
          >
            <Settings size={18} />
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 pb-6 space-y-4">
        {!loggedIn && (
          <button
            type="button"
            onClick={() => navigate('/auth?mode=login')}
            className="w-full rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] flex items-center justify-center">
                <LogIn size={20} />
              </div>
              <div className="text-left">
                <p className="text-[15px] font-semibold text-[var(--ink-primary)]">登录或注册账号</p>
                <p className="text-[12px] text-[var(--ink-secondary)]">同步积分与云端作品</p>
              </div>
            </div>
            <span className="h-10 px-4 rounded-full bg-[var(--obsidian)] text-white text-[13px] font-semibold flex items-center press-scale">
              登录
            </span>
          </button>
        )}

        {/* 创作积分卡片 */}
        <section className="rounded-[22px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[14px] font-semibold text-[var(--ink-primary)]">创作积分</span>
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className={`h-8 px-3 rounded-full text-[12px] font-medium flex items-center gap-1 press-scale ${
                account.allowsImage
                  ? 'bg-[var(--status-success-soft)] text-[var(--status-success)]'
                  : 'bg-[var(--status-warning-soft)] text-[var(--status-warning)]'
              }`}
            >
              <span>{account.groupName}</span>
              <ChevronRight size={12} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-[22px] font-bold text-[var(--ink-primary)] font-mono-num leading-tight">
                {account.creditsBalance.toFixed(2)}
              </p>
              <p className="text-[12px] text-[var(--ink-muted)] mt-1">可用积分</p>
            </div>
            <div>
              <p className="text-[22px] font-bold text-[var(--ink-primary)] font-mono-num leading-tight">
                {account.usageCount}
              </p>
              <p className="text-[12px] text-[var(--ink-muted)] mt-1">创作次数</p>
            </div>
            <div>
              <p className="text-[22px] font-bold text-[var(--ink-primary)] font-mono-num leading-tight">
                {account.totalCostCredits.toFixed(2)}
              </p>
              <p className="text-[12px] text-[var(--ink-muted)] mt-1">累计消耗</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={() => navigate('/credits')}
              className="h-11 rounded-2xl bg-[var(--obsidian)] text-white font-semibold text-[13px] flex items-center justify-center gap-1.5 press-scale"
            >
              <Wallet size={16} />
              <span>充值</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/credits?tab=logs')}
              className="h-11 rounded-2xl bg-[var(--bg-recessed)] text-[var(--ink-primary)] font-semibold text-[13px] flex items-center justify-center gap-1.5 press-scale"
            >
              <ReceiptText size={16} />
              <span>明细</span>
            </button>
          </div>
        </section>

        {/* 作品集 / 已发布 / 收藏 */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-5">
              {[
                { id: 'works' as const, label: '作品', count: works.length },
                { id: 'published' as const, label: '已发布', count: publishedItems.length },
                { id: 'favorites' as const, label: '收藏', count: favoritedItems.length },
              ].map((t) => {
                const active = tab === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTab(t.id)
                      setManageMode(false)
                    }}
                    className="relative min-h-10 flex items-center gap-1"
                  >
                    <span
                      className={`text-[14px] ${
                        active
                          ? 'font-semibold text-[var(--ink-primary)]'
                          : 'font-medium text-[var(--ink-secondary)]'
                      }`}
                    >
                      {t.label}
                    </span>
                    <span className="text-[12px] text-[var(--ink-muted)] tabular-nums">
                      {t.count}
                    </span>
                    {active && (
                      <span className="absolute bottom-0.5 left-0 right-0 h-[2.5px] rounded-full bg-[var(--accent)]" />
                    )}
                  </button>
                )
              })}
            </div>

            {tab === 'works' && works.length > 0 && (
              <button
                type="button"
                onClick={() => setManageMode((m) => !m)}
                className="min-h-10 px-2 text-[13px] font-medium text-[var(--ink-secondary)]"
              >
                {manageMode ? '完成' : '管理'}
              </button>
            )}
          </div>

          {tab === 'works' &&
            (works.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-strong)] py-12 text-center">
                <p className="text-[14px] font-medium text-[var(--ink-secondary)]">暂无作品</p>
              </div>
            ) : (
              <div aria-label="个人作品列表" className="grid grid-cols-3 gap-2">
                {works.map((w) => (
                  <div
                    key={w.id}
                    className="relative aspect-[3/4] rounded-[14px] overflow-hidden bg-[var(--bg-recessed)] border border-[var(--border-subtle)]"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/compare/${w.id}`)}
                      className="block w-full h-full"
                    >
                      <img
                        src={w.thumbUrl}
                        alt=""
                        loading="lazy"
                        className="w-full h-full object-cover object-top"
                      />
                    </button>

                    {w.publishedPostId && !manageMode && (
                      <span
                        aria-label="已发布"
                        className="absolute top-1.5 left-1.5 w-6 h-6 rounded-full bg-black/55 text-white flex items-center justify-center pointer-events-none"
                      >
                        <Globe size={12} />
                      </span>
                    )}

                    {manageMode && (
                      <div className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-1">
                        {!w.publishedPostId && (
                            <button
                              type="button"
                              onClick={() => openPublishSheet(w)}
                              className="flex-1 h-9 rounded-lg bg-[var(--obsidian)] text-white text-[12px] font-semibold flex items-center justify-center gap-1 press-scale"
                            >
                              <Send size={12} />
                              <span>发布</span>
                            </button>
                        )}
                        <button
                          type="button"
                          aria-label="删除作品"
                          onClick={() => deleteWork(w.id)}
                          className="w-8 h-8 rounded-lg bg-black/75 text-white flex items-center justify-center shrink-0"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}

          {tab === 'published' &&
            (publishedItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-strong)] py-12 text-center">
                <p className="text-[14px] font-medium text-[var(--ink-secondary)]">
                  还没有发布作品到广场
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {publishedItems.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => navigate(`/inspiration/${p.id}`)}
                    className="relative aspect-[3/4] rounded-[14px] overflow-hidden bg-[var(--bg-recessed)] border border-[var(--border-subtle)]"
                  >
                    <img src={p.coverUrl} alt={p.title} className="w-full h-full object-cover object-top" />
                    <span className="absolute bottom-1 left-1 right-1 px-1.5 py-0.5 rounded bg-black/60 text-[12px] text-white truncate text-left">
                      {p.title}
                    </span>
                  </button>
                ))}
              </div>
            ))}

          {tab === 'favorites' &&
            (favoritedItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-strong)] py-12 text-center">
                <p className="text-[14px] font-medium text-[var(--ink-secondary)]">暂无收藏</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {favoritedItems.map((fav) => (
                  <button
                    key={fav.id}
                    type="button"
                    onClick={() => navigate(`/inspiration/${fav.id}`)}
                    className="relative aspect-[3/4] rounded-[14px] overflow-hidden bg-[var(--bg-recessed)] border border-[var(--border-subtle)]"
                  >
                    <img src={fav.coverUrl} alt={fav.title} className="w-full h-full object-cover object-top" />
                  </button>
                ))}
              </div>
            ))}
        </section>
      </main>

      <TabBar />
    </div>
  )
}

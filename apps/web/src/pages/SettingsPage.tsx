import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, ChevronRight, RefreshCw, Smartphone } from 'lucide-react'
import { ASPECT_RATIOS, IMAGE_QUALITIES } from '@guangxia/shared'
import { useAppStore } from '../stores/useAppStore'

type OpenPref = null | 'model' | 'chatModel' | 'ratio' | 'quality'

function formatChatModelName(id: string | undefined): string {
  if (!id || id === 'auto') return '自动路由'
  return id
}

export function SettingsPage() {
  const navigate = useNavigate()
  const {
    user,
    groups,
    availableImageModels,
    availableChatModels,
    localCacheSizeLabel,
    switchGroup,
    syncDedicatedKey,
    updatePreferences,
    setPwaSheetOpen,
    refreshLocalCacheStats,
    clearLocalMediaCache,
  } = useAppStore()

  const [openPref, setOpenPref] = useState<OpenPref>(null)
  const [confirmClearCache, setConfirmClearCache] = useState(false)

  useEffect(() => {
    void refreshLocalCacheStats()
  }, [refreshLocalCacheStats])
  const prefs = user.preferences
  const qualityLabel =
    IMAGE_QUALITIES.find((q) => q.id === prefs.defaultQuality)?.label || '高清'

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)]">
      <header
        className="shrink-0 px-3.5 pb-2.5 flex items-center gap-2 border-b border-[var(--border-subtle)]"
        style={{ paddingTop: 'max(10px, var(--safe-top))' }}
      >
        <button
          type="button"
          aria-label="返回"
          onClick={() => navigate(-1)}
          className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--ink-primary)]"
        >
          <ArrowLeft size={20} />
        </button>
        <h1 className="text-[19px] font-bold text-[var(--ink-primary)]">设置</h1>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 py-4 space-y-5">
        {/* 创作线路 */}
        <section className="space-y-2">
          <h2 className="text-[14px] font-semibold text-[var(--ink-secondary)] px-1">创作线路</h2>
          <div className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] p-3 space-y-2">
            {groups.map((g) => {
              const selected = g.id === user.boundGroupId
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => switchGroup(g.id)}
                  className={`w-full rounded-2xl px-3.5 py-3 border text-left flex items-center justify-between gap-2 transition-colors press-scale ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/70'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                        {g.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[12px] font-medium ${
                          g.allowImageGeneration
                            ? 'bg-[var(--status-success-soft)] text-[var(--status-success)]'
                            : 'bg-[var(--status-warning-soft)] text-[var(--status-warning)]'
                        }`}
                      >
                        {g.allowImageGeneration ? '支持生图' : '仅对话'}
                      </span>
                    </div>
                    <p className="text-[12px] text-[var(--ink-muted)] mt-0.5 tabular-nums">
                      {g.platform} · {g.rateMultiplier?.toFixed(1)}x
                    </p>
                  </div>
                  {selected && <Check size={18} className="text-[var(--accent-ink)] shrink-0" />}
                </button>
              )
            })}

            <details className="pt-1">
              <summary className="list-none cursor-pointer px-1 py-2 flex items-center justify-between text-[13px] text-[var(--ink-secondary)]">
                <span>连接与密钥状态</span>
                <ChevronRight size={15} className="text-[var(--ink-muted)]" />
              </summary>
              <div className="mt-1 rounded-xl bg-[var(--bg-canvas)] px-3 py-2.5 flex items-center justify-between gap-2">
                <span className="text-[12px] text-[var(--ink-secondary)] tabular-nums truncate">
                  {user.boundKeyName} · {user.boundKeyMasked}
                </span>
                <button
                  type="button"
                  onClick={() => void syncDedicatedKey()}
                  className="h-8 px-2.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[12px] font-medium text-[var(--ink-primary)] flex items-center gap-1 shrink-0 press-scale"
                >
                  <RefreshCw size={12} />
                  <span>同步</span>
                </button>
              </div>
            </details>
          </div>
        </section>

        {/* 默认创作参数 */}
        <section className="space-y-2">
          <h2 className="text-[14px] font-semibold text-[var(--ink-secondary)] px-1">默认参数</h2>
          <div className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            <div className="px-4 py-3">
              <button
                type="button"
                onClick={() => setOpenPref(openPref === 'model' ? null : 'model')}
                className="w-full min-h-8 flex items-center justify-between"
              >
                <span className="text-[14px] font-medium text-[var(--ink-primary)]">生图模型</span>
                <span className="text-[14px] text-[var(--ink-secondary)] flex items-center gap-1">
                  <span>{prefs.defaultImageModel.replace(/^gpt-image-?/i, 'Image ')}</span>
                  <ChevronRight size={15} className="text-[var(--ink-muted)]" />
                </span>
              </button>
              {openPref === 'model' && (
                <div className="flex flex-wrap gap-2 pt-3">
                  {availableImageModels.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => updatePreferences({ defaultImageModel: m })}
                      className={`h-9 px-3.5 rounded-full text-[12px] font-medium ${
                        prefs.defaultImageModel === m
                          ? 'bg-[var(--ink-primary)] text-white'
                          : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      {m.replace(/^gpt-image-?/i, 'Image ')}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-3">
              <button
                type="button"
                onClick={() => setOpenPref(openPref === 'chatModel' ? null : 'chatModel')}
                className="w-full min-h-8 flex items-center justify-between gap-3"
              >
                <span className="text-[14px] font-medium text-[var(--ink-primary)] shrink-0">
                  对话模型
                </span>
                <span className="text-[14px] text-[var(--ink-secondary)] flex items-center gap-1 min-w-0">
                  <span className="truncate max-w-[180px]">
                    {formatChatModelName(prefs.defaultChatModel)}
                  </span>
                  <ChevronRight size={15} className="text-[var(--ink-muted)] shrink-0" />
                </span>
              </button>
              {openPref === 'chatModel' && (
                <div className="flex flex-wrap gap-2 pt-3 max-h-[210px] overflow-y-auto no-scrollbar">
                  {availableChatModels.map((m) => {
                    const current = prefs.defaultChatModel || 'auto'
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => updatePreferences({ defaultChatModel: m })}
                        className={`h-9 px-3.5 rounded-full text-[12px] font-medium ${
                          current === m
                            ? 'bg-[var(--ink-primary)] text-white'
                            : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                        }`}
                      >
                        {formatChatModelName(m)}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="px-4 py-3">
              <button
                type="button"
                onClick={() => setOpenPref(openPref === 'ratio' ? null : 'ratio')}
                className="w-full min-h-8 flex items-center justify-between"
              >
                <span className="text-[14px] font-medium text-[var(--ink-primary)]">画幅比例</span>
                <span className="text-[14px] text-[var(--ink-secondary)] flex items-center gap-1 tabular-nums">
                  <span>{prefs.defaultRatio === 'auto' ? '自动' : prefs.defaultRatio}</span>
                  <ChevronRight size={15} className="text-[var(--ink-muted)]" />
                </span>
              </button>
              {openPref === 'ratio' && (
                <div className="flex flex-wrap gap-2 pt-3">
                  {ASPECT_RATIOS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => updatePreferences({ defaultRatio: r.id })}
                      className={`h-9 px-3.5 rounded-full text-[12px] font-medium tabular-nums ${
                        prefs.defaultRatio === r.id
                          ? 'bg-[var(--ink-primary)] text-white'
                          : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-3">
              <button
                type="button"
                onClick={() => setOpenPref(openPref === 'quality' ? null : 'quality')}
                className="w-full min-h-8 flex items-center justify-between"
              >
                <span className="text-[14px] font-medium text-[var(--ink-primary)]">画面质量</span>
                <span className="text-[14px] text-[var(--ink-secondary)] flex items-center gap-1">
                  <span>{qualityLabel}</span>
                  <ChevronRight size={15} className="text-[var(--ink-muted)]" />
                </span>
              </button>
              {openPref === 'quality' && (
                <div className="flex flex-wrap gap-2 pt-3">
                  {IMAGE_QUALITIES.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => updatePreferences({ defaultQuality: q.id })}
                      className={`h-9 px-3.5 rounded-full text-[12px] font-medium ${
                        prefs.defaultQuality === q.id
                          ? 'bg-[var(--ink-primary)] text-white'
                          : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-[14px] font-medium text-[var(--ink-primary)]">
                自动存入作品集
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.autoSaveWorks}
                aria-label="自动存入作品集"
                onClick={() => updatePreferences({ autoSaveWorks: !prefs.autoSaveWorks })}
                className={`w-12 h-7 rounded-full p-0.5 transition-colors ${
                  prefs.autoSaveWorks ? 'bg-[var(--accent)]' : 'bg-[var(--bg-pressed)]'
                }`}
              >
                <span
                  className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                    prefs.autoSaveWorks ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>

        {/* 通用 */}
        <section className="space-y-2 pb-4">
          <h2 className="text-[14px] font-semibold text-[var(--ink-secondary)] px-1">通用</h2>
          <div className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setPwaSheetOpen(true)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-2 min-h-12"
            >
              <span className="flex items-center gap-2 text-[14px] font-medium text-[var(--ink-primary)]">
                <Smartphone size={17} className="text-[var(--accent-ink)]" />
                <span>添加到主屏幕</span>
              </span>
              <ChevronRight size={16} className="text-[var(--ink-muted)]" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (!confirmClearCache) {
                  setConfirmClearCache(true)
                  window.setTimeout(() => setConfirmClearCache(false), 3000)
                  return
                }
                setConfirmClearCache(false)
                void clearLocalMediaCache()
              }}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-2 min-h-12"
            >
              <div className="text-left">
                <p className="text-[14px] font-medium text-[var(--ink-primary)]">
                  清理本地图片与会话缓存
                </p>
                <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                  未发布到广场的本地成片将从浏览器清除
                </p>
              </div>
              <span
                className={`flex items-center gap-1 text-[13px] tabular-nums shrink-0 ${
                  confirmClearCache
                    ? 'px-2.5 py-1 rounded-full bg-[var(--status-danger)] text-white font-semibold'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                <span>{confirmClearCache ? '确认清理' : localCacheSizeLabel}</span>
                {!confirmClearCache && <ChevronRight size={16} />}
              </span>
            </button>
          </div>
        </section>
      </main>
    </div>
  )
}

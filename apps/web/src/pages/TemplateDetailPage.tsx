import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Bookmark, Camera, Copy, Heart, Share2, Trash2 } from 'lucide-react'
import { useAppStore } from '../stores/useAppStore'

export function TemplateDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const {
    inspirationItems,
    toggleLikeItem,
    toggleFavoriteItem,
    useTemplateForCreation,
    addRefImage,
    unpublishCommunityPost,
    showToast,
  } = useAppStore()

  const [promptExpanded, setPromptExpanded] = useState(false)
  const [confirmUnpublish, setConfirmUnpublish] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const item = inspirationItems.find((x) => x.id === id)

  if (!item) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center bg-[var(--bg-canvas)]">
        <p className="text-[15px] font-medium text-[var(--ink-secondary)]">该灵感作品已移除</p>
        <button
          type="button"
          onClick={() => navigate('/inspiration', { replace: true })}
          className="h-11 px-6 rounded-full bg-[var(--obsidian)] text-white text-[14px] font-semibold press-scale"
        >
          返回灵感广场
        </button>
      </div>
    )
  }

  const handleMakeSame = () => {
    useTemplateForCreation(item)
    if (item.requiresImage) {
      fileInputRef.current?.click()
      return
    }
    navigate('/')
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)] relative">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) {
            const reader = new FileReader()
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                addRefImage(reader.result)
              }
              navigate('/')
            }
            reader.readAsDataURL(f)
          } else {
            navigate('/')
          }
          e.target.value = ''
        }}
      />

      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-24">
        {/* 满宽范例图 */}
        <div
          className="relative w-full bg-[var(--bg-recessed)]"
          style={{ aspectRatio: `${item.aspectRatio}` }}
        >
          <img src={item.coverUrl} alt={item.title} className="w-full h-full object-cover" />

          <div
            className="absolute top-0 left-0 right-0 px-3.5 flex items-center justify-between"
            style={{ paddingTop: 'max(14px, var(--safe-top))' }}
          >
            <button
              type="button"
              aria-label="返回"
              onClick={() => navigate(-1)}
              className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center active:scale-95"
            >
              <ArrowLeft size={20} />
            </button>

            <div className="flex items-center gap-2">
              {item.isMine && item.source === 'community' && (
                <button
                  type="button"
                  aria-label="下架作品"
                  onClick={() => {
                    if (!confirmUnpublish) {
                      setConfirmUnpublish(true)
                      window.setTimeout(() => setConfirmUnpublish(false), 3000)
                      return
                    }
                    unpublishCommunityPost(item.id)
                    navigate(-1)
                  }}
                  className={`h-11 px-3.5 rounded-full backdrop-blur-md text-white flex items-center justify-center gap-1.5 text-[12px] font-medium active:scale-95 ${
                    confirmUnpublish ? 'bg-[var(--status-danger)]' : 'bg-black/50'
                  }`}
                >
                  <Trash2 size={17} />
                  {confirmUnpublish && <span>确认下架</span>}
                </button>
              )}

              <button
                type="button"
                aria-label="分享链接"
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href)
                  showToast('已复制链接')
                }}
                className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center active:scale-95"
              >
                <Share2 size={18} />
              </button>
            </div>
          </div>
        </div>

        {/* 正文区 */}
        <div className="px-4 pt-4 space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[var(--bg-recessed)] overflow-hidden flex items-center justify-center text-[13px] font-semibold text-[var(--ink-primary)] shrink-0">
                {item.authorAvatar ? (
                  <img
                    src={item.authorAvatar}
                    alt={item.authorName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  item.authorName.slice(0, 1)
                )}
              </div>
              <div className="min-w-0">
                <span className="block text-[14px] font-semibold text-[var(--ink-primary)] truncate">
                  {item.authorName}
                </span>
                <p className="text-[12px] text-[var(--ink-muted)]">
                  {item.createdAt || '精选配方'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => toggleLikeItem(item.id)}
              className={`h-9 px-3.5 rounded-full border text-[12px] font-medium flex items-center gap-1.5 tabular-nums ${
                item.liked
                  ? 'border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]'
              }`}
            >
              <Heart
                size={14}
                className={item.liked ? 'fill-[var(--accent)] text-[var(--accent-ink)]' : ''}
              />
              <span>{item.likesCount}</span>
            </button>
          </div>

          <h1 className="text-[20px] font-bold tracking-tight text-[var(--ink-primary)] leading-snug">
            {item.title}
          </h1>

          {item.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {item.tags.map((tg) => (
                <span
                  key={tg}
                  className="px-3 py-1 rounded-full bg-[var(--bg-recessed)] text-[12px] text-[var(--ink-secondary)]"
                >
                  {tg}
                </span>
              ))}
            </div>
          )}

          {item.showPrompt && item.prompt && (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-semibold text-[var(--ink-primary)]">提示词</h2>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(item.prompt)
                    showToast('已复制提示词')
                  }}
                  className="h-8 px-3 rounded-full bg-[var(--bg-recessed)] text-[12px] font-medium text-[var(--ink-secondary)] flex items-center gap-1"
                >
                  <Copy size={12} />
                  <span>复制</span>
                </button>
              </div>

              <p
                className={`text-[13px] text-[var(--ink-secondary)] leading-relaxed select-text ${
                  promptExpanded ? '' : 'line-clamp-3'
                }`}
              >
                {item.prompt}
              </p>

              {item.prompt.length > 72 && (
                <button
                  type="button"
                  onClick={() => setPromptExpanded((v) => !v)}
                  className="text-[12px] font-medium text-[var(--accent-ink)] py-0.5"
                >
                  {promptExpanded ? '收起' : '展开全部'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 吸底操作栏 */}
      <footer
        className="absolute bottom-0 left-0 right-0 px-4 pt-3 glass-bar border-t border-[var(--border-subtle)] flex items-center gap-2.5"
        style={{ paddingBottom: 'max(14px, var(--safe-bottom))' }}
      >
        <button
          type="button"
          aria-label={item.favorited ? '取消收藏' : '收藏'}
          onClick={() => toggleFavoriteItem(item.id)}
          className={`h-12 px-4 rounded-full border text-[13px] font-semibold flex items-center justify-center gap-1.5 shrink-0 press-scale ${
            item.favorited
              ? 'border-[rgba(240,68,35,0.3)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
          }`}
        >
          <Bookmark
            size={16}
            className={item.favorited ? 'fill-[var(--accent)] text-[var(--accent)]' : ''}
          />
          <span>{item.favorited ? '已收藏' : '收藏'}</span>
        </button>

        <button
          type="button"
          onClick={handleMakeSame}
          className="flex-1 h-12 rounded-full bg-[var(--obsidian)] active:bg-[var(--obsidian-pressed)] text-white font-semibold text-[15px] shadow-[var(--shadow-card)] flex items-center justify-center gap-2 press-scale"
        >
          <Camera size={17} />
          <span>{item.requiresImage ? '选图做同款' : '做同款'}</span>
        </button>
      </footer>
    </div>
  )
}

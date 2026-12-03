import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Bookmark,
  Camera,
  Copy,
  Heart,
  Maximize2,
  Share2,
  Trash2,
} from 'lucide-react'
import { useAppStore } from '../stores/useAppStore'
import { ImageLightbox } from '../components/ImageLightbox'
import {
  formatRatioLabel,
  getCachedImageDimensions,
  recordImageDimensions,
  type ImageDimensions,
} from '../lib/imageRatioCache'

export function TemplateDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const {
    inspirationItems,
    favoritedItemsList,
    ensureInspirationDetail,
    toggleLikeItem,
    toggleFavoriteItem,
    useTemplateForCreation,
    uploadRefFiles,
    unpublishCommunityPost,
    showToast,
  } = useAppStore()

  const [promptExpanded, setPromptExpanded] = useState(false)
  const [confirmUnpublish, setConfirmUnpublish] = useState(false)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const item =
    inspirationItems.find((x) => x.id === id) ||
    favoritedItemsList.find((x) => x.id === id)

  const [dims, setDims] = useState<ImageDimensions | null>(() =>
    getCachedImageDimensions(item?.coverUrl) || null,
  )

  useEffect(() => {
    setDims(getCachedImageDimensions(item?.coverUrl) || null)
  }, [item?.coverUrl])

  useEffect(() => {
    if (!id || item) return
    setLoadingDetail(true)
    void ensureInspirationDetail(id).finally(() => setLoadingDetail(false))
  }, [id, item, ensureInspirationDetail])

  if (!item) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center bg-[var(--bg-canvas)]">
        <p className="text-[15px] font-medium text-[var(--ink-secondary)]">
          {loadingDetail ? '正在加载灵感详情…' : '该灵感作品已移除'}
        </p>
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

  const ratioLabel = dims ? formatRatioLabel(dims.width, dims.height) : ''

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)] relative">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files
          if (files && files.length > 0) {
            void uploadRefFiles(files)
          }
          navigate('/')
          e.target.value = ''
        }}
      />

      {/* 独立极简顶栏，不遮挡任何比例画幅 */}
      <header
        className="shrink-0 px-3.5 pb-2 glass-bar border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 z-10"
        style={{ paddingTop: 'max(10px, var(--safe-top))' }}
      >
        <button
          type="button"
          aria-label="返回"
          onClick={() => navigate(-1)}
          className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ink-primary)] hover:bg-[var(--bg-recessed)] active:scale-95"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-full bg-[var(--bg-recessed)] overflow-hidden flex items-center justify-center text-[12px] font-semibold text-[var(--ink-primary)] shrink-0">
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
          <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate max-w-[160px]">
            {item.authorName}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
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
              className={`h-10 px-3 rounded-full flex items-center justify-center gap-1 text-[12px] font-medium active:scale-95 ${
                confirmUnpublish
                  ? 'bg-[var(--status-danger)] text-white'
                  : 'bg-[var(--bg-recessed)] text-[var(--ink-primary)]'
              }`}
            >
              <Trash2 size={16} />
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
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ink-primary)] hover:bg-[var(--bg-recessed)] active:scale-95"
          >
            <Share2 size={18} />
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-5">
        {/* 自适应完整画幅展示区（点击全屏预览） */}
        <div className="px-3.5 pt-3">
          <button
            type="button"
            aria-label="点击预览完整大图"
            onClick={() => setPreviewOpen(true)}
            style={
              !dims
                ? { minHeight: '220px' }
                : undefined
            }
            className={`group relative block w-fit max-w-full mx-auto rounded-[20px] overflow-hidden bg-[var(--bg-recessed)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] cursor-zoom-in press-scale ${
              !dims ? 'w-full shimmer-develop' : ''
            }`}
          >
            <img
              src={item.coverUrl}
              alt={item.title}
              onLoad={(e) => {
                const img = e.currentTarget
                const recorded = recordImageDimensions(
                  item.coverUrl,
                  img.naturalWidth,
                  img.naturalHeight,
                )
                if (recorded) setDims(recorded)
              }}
              className="w-auto max-w-full h-auto max-h-[64dvh] object-contain block mx-auto"
            />

            <span className="absolute bottom-2.5 right-2.5 h-7 px-2.5 rounded-full bg-black/50 backdrop-blur-md border border-white/15 text-white text-[12px] font-medium font-mono-num flex items-center gap-1.5 pointer-events-none">
              {ratioLabel && <span>{ratioLabel}</span>}
              <Maximize2 size={12} />
            </span>
          </button>
        </div>

        {/* 正文区 */}
        <div className="px-4 pt-3.5 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-[19px] font-bold tracking-tight text-[var(--ink-primary)] leading-snug flex-1">
              {item.title}
            </h1>

            <button
              type="button"
              onClick={() => toggleLikeItem(item.id)}
              className={`h-9 px-3 rounded-full border text-[12px] font-medium flex items-center gap-1.5 shrink-0 tabular-nums press-scale ${
                item.liked
                  ? 'border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]'
              }`}
            >
              <Heart
                size={14}
                className={item.liked ? 'fill-[#E11D48] text-[#E11D48]' : ''}
              />
              <span>{item.likesCount}</span>
            </button>
          </div>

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
                <h2 className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  提示词
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(item.prompt)
                    showToast('已复制提示词')
                  }}
                  className="h-8 px-3 rounded-full bg-[var(--bg-recessed)] text-[12px] font-medium text-[var(--ink-secondary)] flex items-center gap-1 press-scale"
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
                  className="text-[12px] font-semibold text-[var(--accent-ink)] py-0.5"
                >
                  {promptExpanded ? '收起' : '展开全部'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 固底操作栏（独立 Flex 底栏，不遮挡滚动文字） */}
      <footer
        className="shrink-0 px-4 pt-3 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] flex items-center gap-2.5"
        style={{ paddingBottom: 'max(14px, var(--safe-bottom))' }}
      >
        <button
          type="button"
          aria-label={item.favorited ? '取消收藏' : '收藏'}
          onClick={() => toggleFavoriteItem(item.id)}
          className={`h-12 px-4 rounded-full border text-[13px] font-semibold flex items-center justify-center gap-1.5 shrink-0 press-scale ${
            item.favorited
              ? 'border-[var(--obsidian)] bg-[var(--accent-soft)] text-[var(--ink-primary)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
          }`}
        >
          <Bookmark
            size={16}
            className={
              item.favorited
                ? 'fill-[var(--accent)] text-[var(--accent)]'
                : ''
            }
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

      <ImageLightbox
        open={previewOpen}
        images={[item.coverUrl]}
        alt={item.title}
        onClose={() => setPreviewOpen(false)}
        actionLabel={item.requiresImage ? '选图做同款' : '做同款'}
        onAction={handleMakeSame}
      />
    </div>
  )
}

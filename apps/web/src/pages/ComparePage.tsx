import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  BookmarkPlus,
  Columns2,
  Download,
  Eye,
  Maximize2,
  PenLine,
  Send,
  Share2,
  Trash2,
} from 'lucide-react'
import { useAppStore } from '../stores/useAppStore'
import { BeforeAfterSlider } from '../components/BeforeAfterSlider'
import { ImageLightbox } from '../components/ImageLightbox'
import { buildFileDownloadUrl } from '../lib/api'
import { triggerImageDownload } from '../lib/localMediaDb'

export function ComparePage() {
  const { workId } = useParams()
  const navigate = useNavigate()
  const {
    bootstrapped,
    findWorkOrOutput,
    saveWorkManually,
    deleteWork,
    openPublishSheet,
    addRefImage,
    setDraft,
    showToast,
    unpublishCommunityPost,
  } = useAppStore()

  const [confirmDelete, setConfirmDelete] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [compareMode, setCompareMode] = useState(false)
  const [peekingOriginal, setPeekingOriginal] = useState(false)

  const resolved = findWorkOrOutput(workId)

  useEffect(() => {
    setCompareMode(false)
    setPeekingOriginal(false)
  }, [workId])

  if (!resolved) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center bg-[var(--bg-canvas)]">
        <p className="text-[15px] font-medium text-[var(--ink-secondary)]">
          {!bootstrapped ? '正在读取本地缓存作品…' : '本地成片记录不存在或已清理'}
        </p>
        <button
          type="button"
          onClick={() => navigate('/', { replace: true })}
          className="h-11 px-6 rounded-full bg-[var(--obsidian)] text-white text-[14px] font-semibold press-scale"
        >
          返回创作
        </button>
      </div>
    )
  }

  const { work, savedInPortfolio } = resolved
  const canCompare = Boolean(work.originalUrl && work.originalUrl !== work.imageUrl)
  const displayedUrl =
    peekingOriginal && canCompare ? work.originalUrl! : work.imageUrl

  const handleDownload = async () => {
    const filename = `guangxia-${work.id.slice(0, 8)}.jpg`
    await triggerImageDownload(work.imageUrl, filename, buildFileDownloadUrl)
    showToast('已开始保存原图', 'success')
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)]">
      <header
        className="shrink-0 px-3.5 pb-2 flex items-center justify-between gap-2"
        style={{ paddingTop: 'max(10px, var(--safe-top))' }}
      >
        <button
          type="button"
          aria-label="返回"
          onClick={() => navigate(-1)}
          className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ink-primary)] active:bg-[var(--bg-recessed)]"
        >
          <ArrowLeft size={20} />
        </button>

        {canCompare ? (
          <div className="p-1 rounded-full bg-[var(--bg-recessed)] flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setCompareMode(false)}
              className={`h-7 px-3 rounded-full text-[12px] font-semibold transition-all ${
                !compareMode
                  ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-card)]'
                  : 'text-[var(--ink-secondary)]'
              }`}
            >
              成片预览
            </button>
            <button
              type="button"
              onClick={() => setCompareMode(true)}
              className={`h-7 px-3 rounded-full text-[12px] font-semibold flex items-center gap-1 transition-all ${
                compareMode
                  ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-card)]'
                  : 'text-[var(--ink-secondary)]'
              }`}
            >
              <Columns2 size={12} />
              <span>修图对比</span>
            </button>
          </div>
        ) : (
          <h1 className="text-[17px] font-semibold text-[var(--ink-primary)]">
            成片详情
          </h1>
        )}

        {savedInPortfolio ? (
          <button
            type="button"
            aria-label="删除作品"
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true)
                window.setTimeout(() => setConfirmDelete(false), 3000)
                return
              }
              deleteWork(work.id)
              navigate(-1)
            }}
            className={`h-10 px-3 rounded-full flex items-center justify-center gap-1 text-[12px] font-medium ${
              confirmDelete
                ? 'bg-[var(--status-danger)] text-white'
                : 'text-[var(--ink-secondary)] active:bg-[var(--bg-recessed)]'
            }`}
          >
            <Trash2 size={17} />
            {confirmDelete && <span>确认</span>}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => saveWorkManually(work)}
            className="h-9 px-3 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[12px] font-medium text-[var(--ink-primary)] flex items-center gap-1"
          >
            <BookmarkPlus size={14} />
            <span>存作品集</span>
          </button>
        )}
      </header>

      {/* 默认展示完整成片预览；单参考图作品可按需切换修图对比 */}
      <div className="flex-1 min-h-0 px-4 pb-3 flex flex-col">
        <div className="flex-1 min-h-0 relative flex items-center justify-center">
          {compareMode && canCompare ? (
            <BeforeAfterSlider
              originalUrl={work.originalUrl!}
              resultUrl={work.imageUrl}
            />
          ) : (
            <div className="relative inline-flex max-w-full max-h-full rounded-[22px] overflow-hidden bg-[var(--bg-recessed)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)]">
              <button
                type="button"
                aria-label="点击全屏缩放预览成片"
                onClick={() => setPreviewOpen(true)}
                className="relative block max-w-full max-h-full cursor-zoom-in"
              >
                <img
                  src={displayedUrl}
                  alt="成片"
                  className="w-auto h-auto max-w-full max-h-[64dvh] object-contain block"
                />
                {peekingOriginal && (
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md text-[12px] font-semibold text-white pointer-events-none">
                    参考原图
                  </span>
                )}
                <span className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/48 backdrop-blur-md text-white flex items-center justify-center pointer-events-none">
                  <Maximize2 size={14} />
                </span>
              </button>

              {canCompare && (
                <button
                  type="button"
                  onPointerDown={() => setPeekingOriginal(true)}
                  onPointerUp={() => setPeekingOriginal(false)}
                  onPointerLeave={() => setPeekingOriginal(false)}
                  onPointerCancel={() => setPeekingOriginal(false)}
                  className="absolute bottom-3 right-3 z-10 h-8 px-3 rounded-full bg-black/58 backdrop-blur-md border border-white/18 text-white text-[12px] font-medium flex items-center gap-1.5 active:scale-95"
                >
                  <Eye size={13} />
                  <span>按住看原图</span>
                </button>
              )}
            </div>
          )}
        </div>

        <p className="text-center text-[12px] text-[var(--ink-muted)] mt-2 font-mono-num">
          {work.model.replace(/^gpt-image-?/i, 'Image ')} · {work.size} · {work.createdAt}
        </p>
      </div>

      {/* 底部操作区 */}
      <footer
        className="shrink-0 px-4 pt-3 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] shadow-[var(--shadow-card)] rounded-t-[24px] space-y-2.5"
        style={{ paddingBottom: 'max(16px, var(--safe-bottom))' }}
      >
        <button
          type="button"
          onClick={handleDownload}
          className="w-full h-12 rounded-full bg-[var(--obsidian)] active:bg-[var(--obsidian-pressed)] text-white font-semibold text-[15px] shadow-[var(--shadow-card)] flex items-center justify-center gap-2 press-scale"
        >
          <Download size={18} />
          <span>保存原图</span>
        </button>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => {
              if (work.publishedPostId) {
                unpublishCommunityPost(work.publishedPostId)
              } else {
                openPublishSheet(work)
              }
            }}
            className={`h-11 rounded-2xl border text-[13px] font-medium flex items-center justify-center gap-1.5 ${
              work.publishedPostId
                ? 'border-[var(--status-success)]/30 bg-[var(--status-success-soft)] text-[var(--status-success)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]'
            }`}
          >
            <Send size={14} />
            <span>{work.publishedPostId ? '下架' : '发广场'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              addRefImage(work.imageUrl)
              setDraft('')
              navigate('/')
              showToast('已载入参考图槽，可输入修改意见')
            }}
            className="h-11 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[13px] font-medium text-[var(--ink-primary)] flex items-center justify-center gap-1.5"
          >
            <PenLine size={14} />
            <span>继续改图</span>
          </button>

          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(window.location.href)
              showToast('已复制分享链接', 'success')
            }}
            className="h-11 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[13px] font-medium text-[var(--ink-primary)] flex items-center justify-center gap-1.5"
          >
            <Share2 size={14} />
            <span>分享链接</span>
          </button>
        </div>
      </footer>

      <ImageLightbox
        open={previewOpen}
        images={[work.imageUrl]}
        compareOriginalUrl={canCompare ? work.originalUrl : undefined}
        alt="成片高清预览"
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  )
}

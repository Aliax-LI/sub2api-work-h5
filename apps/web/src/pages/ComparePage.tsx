import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, BookmarkPlus, Download, PenLine, Send, Share2, Trash2 } from 'lucide-react'
import { useAppStore } from '../stores/useAppStore'
import { BeforeAfterSlider } from '../components/BeforeAfterSlider'

export function ComparePage() {
  const { workId } = useParams()
  const navigate = useNavigate()
  const {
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
  const resolved = findWorkOrOutput(workId)

  if (!resolved) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center bg-[var(--bg-canvas)]">
        <p className="text-[15px] font-medium text-[var(--ink-secondary)]">成片记录不存在或已删除</p>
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

  const handleDownload = async () => {
    try {
      const canShareFiles =
        typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
      if (canShareFiles) {
        const resp = await fetch(work.imageUrl)
        const blob = await resp.blob()
        const file = new File([blob], `guangxia-${work.id}.jpg`, { type: blob.type || 'image/jpeg' })
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: '光匣成片' })
          return
        }
      }
    } catch {
      // 用户取消分享或跨域限制时回退为直接下载
    }

    const link = document.createElement('a')
    link.href = work.imageUrl
    link.download = `guangxia-${work.id}.jpg`
    link.target = '_blank'
    link.rel = 'noopener'
    link.click()
    showToast('已开始保存原图', 'success')
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)]">
      <header
        className="shrink-0 px-3.5 pb-2 flex items-center justify-between"
        style={{ paddingTop: 'max(10px, var(--safe-top))' }}
      >
        <button
          type="button"
          aria-label="返回"
          onClick={() => navigate(-1)}
          className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--ink-primary)] active:bg-[var(--bg-recessed)]"
        >
          <ArrowLeft size={20} />
        </button>

        <h1 className="text-[17px] font-semibold text-[var(--ink-primary)]">
          {work.originalUrl ? '成片对比' : '成片预览'}
        </h1>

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
            className={`h-11 px-3 rounded-full flex items-center justify-center gap-1 text-[12px] font-medium ${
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

      {/* 成片与对比舞台 */}
      <div className="flex-1 min-h-0 px-4 pb-3 flex flex-col">
        <div className="flex-1 min-h-0">
          {work.originalUrl ? (
            <BeforeAfterSlider originalUrl={work.originalUrl} resultUrl={work.imageUrl} />
          ) : (
            <div className="w-full h-full rounded-[22px] overflow-hidden bg-[var(--bg-recessed)] border border-[var(--border-subtle)]">
              <img src={work.imageUrl} alt="成片" className="w-full h-full object-cover" />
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
              setDraft(work.prompt)
              navigate('/')
              showToast('已载入改图')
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
    </div>
  )
}

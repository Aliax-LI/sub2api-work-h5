import { useEffect, useState } from 'react'
import { Check, Lock, Sparkles } from 'lucide-react'
import {
  INSPIRATION_STYLE_TAGS,
  PUBLISH_CATEGORIES,
  type TemplateCategoryId,
} from '@guangxia/shared'
import { useAppStore } from '../stores/useAppStore'
import { BottomSheet } from './BottomSheet'

export function PublishToSquareSheet() {
  const {
    publishWorkTarget,
    publishingWork,
    openPublishSheet,
    publishWorkToCommunity,
  } = useAppStore()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] =
    useState<Exclude<TemplateCategoryId, 'all' | 'community'>>('portrait')
  const [tags, setTags] = useState<string[]>(['人像写真'])
  const [showAllTags, setShowAllTags] = useState(false)
  const [showPrompt, setShowPrompt] = useState(true)

  useEffect(() => {
    if (!publishWorkTarget) return
    const fallbackTitle = publishWorkTarget.prompt.replace(/[，。,.].*$/, '').slice(0, 18)
    setTitle(fallbackTitle || '我的光影作品')
    setDescription('')
    setCategory('portrait')
    setTags(['人像写真'])
    setShowPrompt(true)
  }, [publishWorkTarget])

  const selectableTags = INSPIRATION_STYLE_TAGS.filter((t) => t !== '全部')
  const visibleTags = showAllTags ? selectableTags : selectableTags.slice(0, 6)

  const toggleTag = (tag: string) => {
    setTags((prev) =>
      prev.includes(tag)
        ? prev.length > 1
          ? prev.filter((t) => t !== tag)
          : prev
        : [...prev.slice(0, 2), tag],
    )
  }

  const handleSubmit = () => {
    if (!publishWorkTarget) return
    publishWorkToCommunity({
      work: publishWorkTarget,
      title: title.trim() || '我的光影作品',
      description: description.trim(),
      category,
      tags,
      showPrompt,
    })
  }

  return (
    <BottomSheet
      open={Boolean(publishWorkTarget)}
      onClose={() => openPublishSheet(null)}
      title="发布到灵感广场"
      subtitle="让更多创作者欣赏你的成图或一键拍同款"
      footer={
        <button
          type="button"
          disabled={publishingWork}
          onClick={handleSubmit}
          className="w-full h-12 rounded-[14px] bg-[var(--obsidian)] disabled:opacity-60 text-white text-[14px] font-semibold flex items-center justify-center gap-2 press-scale"
        >
          <Sparkles className="w-4 h-4 text-[#E6C57B]" />
          <span>{publishingWork ? '正在上传发布…' : '确认发布作品'}</span>
        </button>
      }
    >
      {publishWorkTarget && (
        <div className="space-y-4">
          <div className="p-3 rounded-[16px] bg-[var(--bg-recessed)] flex items-center gap-3">
            <img
              src={publishWorkTarget.thumbUrl}
              alt={title}
              className="w-16 h-16 rounded-[12px] object-cover shrink-0 bg-white"
            />
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--status-success)]">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>仅上传该成图至广场，参考原图保留在本地浏览器</span>
              </div>
              <p className="text-[12px] text-[var(--ink-secondary)] line-clamp-2">
                {publishWorkTarget.prompt}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[var(--ink-secondary)] mb-1.5">
              作品标题
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={30}
              placeholder="给作品起个名字"
              className="w-full h-11 px-3.5 rounded-[12px] bg-[var(--bg-recessed)] text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[var(--ink-secondary)] mb-1.5">
              创作心得（选填）
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={100}
              placeholder="聊聊光线、构图或修图思路…"
              className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--bg-recessed)] text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] resize-none"
            />
          </div>

          <div>
            <span className="block text-[12px] font-semibold text-[var(--ink-secondary)] mb-2">
              所属频道
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PUBLISH_CATEGORIES.map((c) => {
                const active = category === c.id
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={`h-10 px-3.5 rounded-full text-[13px] font-semibold transition-colors press-scale ${
                      active
                        ? 'bg-[var(--obsidian)] text-white'
                        : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    {c.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] font-semibold text-[var(--ink-secondary)]">
                风格标签（最多 3 个）
              </span>
              <button
                type="button"
                onClick={() => setShowAllTags((v) => !v)}
                className="text-[12px] font-semibold text-[var(--accent-ink)]"
              >
                {showAllTags ? '收起' : '更多标签'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {visibleTags.map((tag) => {
                const active = tags.includes(tag)
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`h-10 px-3 rounded-full text-[12px] font-semibold flex items-center gap-1 transition-colors press-scale ${
                      active
                        ? 'bg-[var(--obsidian)] text-white border border-[var(--obsidian)]'
                        : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    {active && <Check className="w-3.5 h-3.5" />}
                    <span>{tag}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowPrompt((v) => !v)}
            className="w-full p-3.5 rounded-[16px] bg-[var(--bg-recessed)] flex items-center justify-between gap-3 text-left press-scale"
          >
            <div>
              <p className="text-[14px] font-semibold text-[var(--ink-primary)]">
                公开画面描述词
              </p>
              <p className="text-[12px] text-[var(--ink-muted)]">
                开启后，其他用户可查看配方并一键做同款
              </p>
            </div>
            <span
              className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                showPrompt ? 'bg-[var(--accent)]' : 'bg-[var(--bg-pressed)]'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                  showPrompt ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>
      )}
    </BottomSheet>
  )
}

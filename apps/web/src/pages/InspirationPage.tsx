import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Heart, Search, X } from 'lucide-react'
import {
  INSPIRATION_CATEGORIES,
  type InspirationItem,
  type TemplateCategoryId,
} from '@guangxia/shared'
import { useAppStore } from '../stores/useAppStore'
import { TabBar } from '../components/TabBar'
import {
  getCachedImageRatio,
  recordImageDimensions,
} from '../lib/imageRatioCache'

const VALID_CATEGORIES = new Set<string>(
  INSPIRATION_CATEGORIES.map((c) => c.id),
)

interface InspirationMasonryCardProps {
  item: InspirationItem
  onOpenDetail: () => void
  onToggleLike: () => void
}

function InspirationMasonryCard({
  item,
  onOpenDetail,
  onToggleLike,
}: InspirationMasonryCardProps) {
  const cachedRatio = getCachedImageRatio(item.coverUrl)
  const [loaded, setLoaded] = useState(Boolean(cachedRatio))

  return (
    <article className="space-y-1.5 anim-card-in">
      <button
        type="button"
        onClick={onOpenDetail}
        style={
          !loaded && cachedRatio
            ? { aspectRatio: `${cachedRatio}` }
            : undefined
        }
        className={`block w-full rounded-[16px] overflow-hidden bg-[var(--bg-recessed)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] press-scale ${
          !loaded && !cachedRatio ? 'min-h-[168px] shimmer-develop' : ''
        }`}
      >
        <img
          src={item.coverUrl}
          alt={item.title}
          loading="lazy"
          onLoad={(e) => {
            const img = e.currentTarget
            recordImageDimensions(
              item.coverUrl,
              img.naturalWidth,
              img.naturalHeight,
            )
            setLoaded(true)
          }}
          onError={() => setLoaded(true)}
          className={`w-full h-auto max-h-[380px] object-contain block mx-auto transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </button>

      <div className="px-0.5">
        <button
          type="button"
          onClick={onOpenDetail}
          className="block w-full text-left text-[13px] font-medium text-[var(--ink-primary)] line-clamp-1"
        >
          {item.title}
        </button>
        <div className="flex items-center justify-between gap-2 -mr-1.5">
          <span className="text-[12px] text-[var(--ink-muted)] truncate">
            {item.authorName}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onToggleLike()
            }}
            className="min-h-9 min-w-11 px-1.5 flex items-center justify-end gap-1 text-[12px] text-[var(--ink-secondary)] shrink-0 tabular-nums press-scale"
            aria-label={item.liked ? '取消点赞收藏' : '点赞并收藏'}
          >
            <Heart
              size={14}
              className={item.liked ? 'fill-[#E11D48] text-[#E11D48]' : ''}
            />
            <span
              className={
                item.liked
                  ? 'text-[#E11D48] font-semibold'
                  : 'text-[var(--ink-muted)]'
              }
            >
              {item.likesCount}
            </span>
          </button>
        </div>
      </div>
    </article>
  )
}

export function InspirationPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const {
    inspirationItems,
    inspirationLoading,
    inspirationHasMore,
    loadInspirationFeed,
    toggleLikeItem,
  } = useAppStore()

  const initialCatRaw = searchParams.get('cat') || 'all'
  const initialCat: TemplateCategoryId = VALID_CATEGORIES.has(initialCatRaw)
    ? (initialCatRaw as TemplateCategoryId)
    : 'all'
  const initialQ = searchParams.get('q') || ''

  const [keyword, setKeyword] = useState(initialQ)
  const [activeCategory, setActiveCategory] =
    useState<TemplateCategoryId>(initialCat)
  const [page, setPage] = useState(1)

  const syncUrlParams = (cat: TemplateCategoryId, q: string) => {
    const next = new URLSearchParams()
    if (cat !== 'all') next.set('cat', cat)
    if (q.trim()) next.set('q', q.trim())
    setSearchParams(next, { replace: true })
  }

  useEffect(() => {
    setPage(1)
    syncUrlParams(activeCategory, keyword)
    const timer = window.setTimeout(() => {
      void loadInspirationFeed({
        category: activeCategory,
        q: keyword.trim(),
        page: 1,
        append: false,
      })
    }, keyword.trim() ? 240 : 0)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategory, keyword, loadInspirationFeed])

  const filtered = inspirationItems

  const [leftCol, rightCol] = useMemo(() => {
    const left: InspirationItem[] = []
    const right: InspirationItem[] = []
    let lh = 0
    let rh = 0
    for (const item of filtered) {
      const realRatio = getCachedImageRatio(item.coverUrl)
      // height / width weight + compact footer height weight
      const heightOverWidth = realRatio
        ? Math.min(2.2, Math.max(0.5, 1 / realRatio))
        : item.aspectRatio > 0
          ? item.aspectRatio
          : 1.3
      const cardWeight = heightOverWidth + 0.28
      if (lh <= rh) {
        left.push(item)
        lh += cardWeight
      } else {
        right.push(item)
        rh += cardWeight
      }
    }
    return [left, right]
  }, [filtered])

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)] relative">
      {/* 吸顶搜索与单行分类 */}
      <header
        className="shrink-0 bg-[var(--bg-canvas)]/95 backdrop-blur-md border-b border-[var(--border-subtle)] z-10"
        style={{ paddingTop: 'max(12px, var(--safe-top))' }}
      >
        <div className="px-4 pb-2.5">
          <div className="h-11 rounded-full bg-[var(--bg-recessed)] px-3.5 flex items-center gap-2">
            <Search size={16} className="text-[var(--ink-muted)] shrink-0" />
            <input
              type="text"
              aria-label="搜索灵感"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索灵感"
              className="flex-1 bg-transparent text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
            {keyword && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setKeyword('')}
                className="w-9 h-9 -mr-1.5 rounded-full flex items-center justify-center text-[var(--ink-muted)]"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-5 overflow-x-auto no-scrollbar px-4 pr-6 pb-2">
          {INSPIRATION_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className="relative h-9 flex items-center whitespace-nowrap shrink-0"
              >
                <span
                  className={`text-[14px] transition-colors ${
                    active
                      ? 'font-semibold text-[var(--ink-primary)]'
                      : 'font-medium text-[var(--ink-secondary)]'
                  }`}
                >
                  {cat.label}
                </span>
                {active && (
                  <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-5 h-[2.5px] rounded-full bg-[var(--accent)]" />
                )}
              </button>
            )
          })}
        </div>
      </header>

      {/* 自适应原图比例双列瀑布流 */}
      <main className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-3.5 py-3.5">
        {filtered.length === 0 ? (
          <div className="py-20 text-center space-y-3">
            <p className="text-[15px] font-semibold text-[var(--ink-primary)]">
              {inspirationLoading
                ? '正在加载灵感作品…'
                : activeCategory === 'community' && !keyword.trim()
                  ? '广场暂无用户发布的作品'
                  : '没有找到匹配灵感'}
            </p>
            {!inspirationLoading && (activeCategory !== 'community' || Boolean(keyword.trim())) && (
              <button
                type="button"
                onClick={() => {
                  setKeyword('')
                  setActiveCategory('all')
                }}
                className="h-11 px-5 rounded-full bg-[var(--obsidian)] text-white text-[13px] font-semibold press-scale"
              >
                回到精选
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 pb-4 items-start">
            {[leftCol, rightCol].map((col, colIdx) => (
              <div key={colIdx} className="space-y-3.5">
                {col.map((item) => (
                  <InspirationMasonryCard
                    key={item.id}
                    item={item}
                    onOpenDetail={() => navigate(`/inspiration/${item.id}`)}
                    onToggleLike={() => toggleLikeItem(item.id)}
                  />
                ))}
              </div>
            ))}
          </div>
        )}

        {filtered.length > 0 && inspirationHasMore && (
          <div className="pt-2 pb-6 flex justify-center">
            <button
              type="button"
              disabled={inspirationLoading}
              onClick={() => {
                const nextPage = page + 1
                setPage(nextPage)
                void loadInspirationFeed({
                  category: activeCategory,
                  q: keyword.trim(),
                  page: nextPage,
                  append: true,
                })
              }}
              className="h-10 px-5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] text-[13px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] press-scale"
            >
              {inspirationLoading ? '加载中…' : '加载更多灵感'}
            </button>
          </div>
        )}
      </main>

      <TabBar />
    </div>
  )
}

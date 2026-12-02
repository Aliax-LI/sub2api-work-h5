import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Heart, Search, X } from 'lucide-react'
import { INSPIRATION_CATEGORIES, type TemplateCategoryId } from '@guangxia/shared'
import { useAppStore } from '../stores/useAppStore'
import { TabBar } from '../components/TabBar'

export function InspirationPage() {
  const navigate = useNavigate()
  const { inspirationItems, toggleLikeItem } = useAppStore()

  const [keyword, setKeyword] = useState('')
  const [activeCategory, setActiveCategory] = useState<TemplateCategoryId>('all')

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    return inspirationItems.filter((item) => {
      if (activeCategory === 'community' && item.source !== 'community') return false
      if (
        activeCategory !== 'all' &&
        activeCategory !== 'community' &&
        item.category !== activeCategory
      ) {
        return false
      }
      if (q) {
        const hay = `${item.title} ${item.tags.join(' ')} ${item.authorName}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [inspirationItems, activeCategory, keyword])

  const [leftCol, rightCol] = useMemo(() => {
    const left: typeof filtered = []
    const right: typeof filtered = []
    let lh = 0
    let rh = 0
    for (const item of filtered) {
      const weight = 1 / (item.aspectRatio || 1.25)
      if (lh <= rh) {
        left.push(item)
        lh += weight
      } else {
        right.push(item)
        rh += weight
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

      {/* 双列错落瀑布流 */}
      <main className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-3.5 py-3.5">
        {filtered.length === 0 ? (
          <div className="py-20 text-center space-y-3">
            <p className="text-[15px] font-semibold text-[var(--ink-primary)]">没有找到匹配灵感</p>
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
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 pb-4">
            {[leftCol, rightCol].map((col, colIdx) => (
              <div key={colIdx} className="space-y-4">
                {col.map((item) => (
                  <article key={item.id} className="space-y-1.5 anim-card-in">
                    <button
                      type="button"
                      onClick={() => navigate(`/inspiration/${item.id}`)}
                      className="block w-full rounded-[16px] overflow-hidden bg-[var(--bg-recessed)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] press-scale"
                      style={{ aspectRatio: `${item.aspectRatio}` }}
                    >
                      <img
                        src={item.coverUrl}
                        alt={item.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </button>

                    <div className="px-0.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/inspiration/${item.id}`)}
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
                          onClick={() => toggleLikeItem(item.id)}
                          className="min-h-9 min-w-11 px-1.5 flex items-center justify-end gap-1 text-[12px] text-[var(--ink-secondary)] shrink-0 tabular-nums"
                          aria-label="点赞"
                        >
                          <Heart
                            size={14}
                            className={item.liked ? 'fill-[var(--accent)] text-[var(--accent-ink)]' : ''}
                          />
                          {(item.liked || item.source === 'community') && (
                            <span
                              className={item.liked ? 'text-[var(--accent-ink)] font-medium' : ''}
                            >
                              {item.likesCount}
                            </span>
                          )}
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ))}
          </div>
        )}
      </main>

      <TabBar />
    </div>
  )
}

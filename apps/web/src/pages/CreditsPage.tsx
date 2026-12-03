import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Gift, Image as ImageIcon, MessageSquareText, Wallet } from 'lucide-react'
import { useAppStore } from '../stores/useAppStore'

type LogFilter = 'all' | 'image' | 'chat' | 'redeem'

export function CreditsPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const logsSectionRef = useRef<HTMLElement | null>(null)

  const { account, logs, redeemCode, refreshAccountAndLogs, showToast } = useAppStore()
  const [code, setCode] = useState('')
  const [redeeming, setRedeeming] = useState(false)
  const [filter, setFilter] = useState<LogFilter>('all')

  useEffect(() => {
    void refreshAccountAndLogs()
  }, [refreshAccountAndLogs])

  useEffect(() => {
    if (params.get('tab') === 'logs') {
      logsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [params])

  const filteredLogs = logs.filter((l) => {
    if (filter === 'all') return true
    if (filter === 'redeem') return l.kind === 'redeem' || l.kind === 'bonus'
    return l.kind === filter
  })

  const handleRedeem = async () => {
    if (redeeming) return
    setRedeeming(true)
    const res = await redeemCode(code)
    setRedeeming(false)
    showToast(res.message, res.ok ? 'success' : 'danger')
    if (res.ok) setCode('')
  }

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
          className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--ink-primary)] active:bg-[var(--bg-recessed)]"
        >
          <ArrowLeft size={20} />
        </button>
        <h1 className="text-[18px] font-bold text-[var(--ink-primary)]">积分与充值</h1>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 py-4 space-y-5">
        <section className="rounded-[22px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] p-4 space-y-4">
          <div>
            <p className="text-[12px] text-[var(--ink-secondary)]">当前可用积分</p>
            <p className="text-[32px] font-bold tracking-tight text-[var(--ink-primary)] font-mono-num leading-tight mt-0.5">
              {account.creditsBalance.toFixed(2)}
            </p>
          </div>

          <div className="h-px bg-[var(--border-subtle)]" />

          <div className="space-y-2">
            <label
              htmlFor="redeem-input"
              className="block text-[13px] font-semibold text-[var(--ink-primary)]"
            >
              卡密充值
            </label>
            <div className="flex items-center gap-2">
              <input
                id="redeem-input"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="输入充值卡密"
                className="flex-1 h-11 rounded-2xl bg-[var(--bg-recessed)] px-3.5 text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
              <button
                type="button"
                disabled={!code.trim()}
                onClick={handleRedeem}
                className={`h-11 px-4 rounded-2xl text-[14px] font-semibold shrink-0 transition-colors press-scale ${
                  code.trim()
                    ? 'bg-[var(--obsidian)] active:bg-[var(--obsidian-pressed)] text-white'
                    : 'bg-[var(--bg-pressed)] text-[var(--ink-muted)]'
                }`}
              >
                兑换
              </button>
            </div>
          </div>
        </section>

        <section ref={logsSectionRef} className="space-y-3 pb-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">收支明细</h2>
            <div className="flex items-center gap-1">
              {[
                { id: 'all' as const, label: '全部' },
                { id: 'image' as const, label: '画图' },
                { id: 'chat' as const, label: '助手' },
                { id: 'redeem' as const, label: '充值' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`h-9 px-3 rounded-full text-[12px] font-semibold press-scale ${
                    filter === f.id
                      ? 'bg-[var(--obsidian)] text-white'
                      : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] divide-y divide-[var(--border-subtle)]">
            {filteredLogs.map((row) => {
              const positive = row.creditsDelta > 0
              return (
                <div key={row.id} className="px-3.5 py-3.5 flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                      positive
                        ? 'bg-[var(--status-success-soft)] text-[var(--status-success)]'
                        : row.kind === 'image'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                          : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    {row.kind === 'redeem' ? (
                      <Wallet size={17} />
                    ) : row.kind === 'bonus' ? (
                      <Gift size={17} />
                    ) : row.kind === 'image' ? (
                      <ImageIcon size={17} />
                    ) : (
                      <MessageSquareText size={17} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-[var(--ink-primary)] truncate">
                      {row.title}
                    </p>
                    <p className="text-[12px] text-[var(--ink-muted)] mt-0.5 truncate">{row.meta}</p>
                  </div>
                  <span
                    className={`text-[15px] font-semibold shrink-0 tabular-nums ${
                      positive ? 'text-[var(--status-success)]' : 'text-[var(--ink-primary)]'
                    }`}
                  >
                    {positive ? `+${row.creditsDelta.toFixed(2)}` : row.creditsDelta.toFixed(2)}
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      </main>
    </div>
  )
}

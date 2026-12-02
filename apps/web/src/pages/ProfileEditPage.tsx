import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Camera, ChevronRight, Copy } from 'lucide-react'
import { INSPIRATION_STYLE_TAGS } from '@guangxia/shared'
import { useAppStore } from '../stores/useAppStore'

const STYLE_OPTIONS = INSPIRATION_STYLE_TAGS.filter((t) => t !== '全部').slice(0, 8)

export function ProfileEditPage() {
  const navigate = useNavigate()
  const { user, updateProfile, logout, showToast } = useAppStore()
  const [nickname, setNickname] = useState(user.nickname)
  const [bio, setBio] = useState(user.bio)
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl)
  const [styleTags, setStyleTags] = useState<string[]>(user.styleTags)
  const avatarInputRef = useRef<HTMLInputElement | null>(null)

  const toggleStyle = (tag: string) => {
    setStyleTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : prev.length >= 4 ? prev : [...prev, tag],
    )
  }

  const handleSave = () => {
    updateProfile({
      nickname: nickname.trim() || user.nickname,
      bio: bio.trim(),
      avatarUrl,
      styleTags,
    })
    showToast('已保存资料', 'success')
    navigate(-1)
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)]">
      <header
        className="shrink-0 px-3.5 pb-2.5 flex items-center justify-between border-b border-[var(--border-subtle)]"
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
        <h1 className="text-[18px] font-bold text-[var(--ink-primary)]">编辑资料</h1>
        <button
          type="button"
          onClick={handleSave}
          className="h-11 px-3 text-[15px] font-semibold text-[var(--accent-ink)]"
        >
          保存
        </button>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 py-5 space-y-5">
        <div className="flex justify-center">
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (!f) return
              const reader = new FileReader()
              reader.onload = () => {
                if (typeof reader.result === 'string') setAvatarUrl(reader.result)
              }
              reader.readAsDataURL(f)
            }}
          />
          <button
            type="button"
            aria-label="更换头像"
            onClick={() => avatarInputRef.current?.click()}
            className="relative w-22 h-22 rounded-full overflow-hidden border border-[var(--border-strong)]"
          >
            <img src={avatarUrl} alt="头像" className="w-full h-full object-cover" />
            <span className="absolute bottom-1 right-1 w-7 h-7 rounded-full bg-[var(--ink-primary)] text-white flex items-center justify-center border-2 border-white">
              <Camera size={13} />
            </span>
          </button>
        </div>

        <section className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <label
              htmlFor="nick"
              className="text-[14px] font-medium text-[var(--ink-secondary)] shrink-0"
            >
              昵称
            </label>
            <input
              id="nick"
              type="text"
              maxLength={32}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              className="flex-1 text-right text-[16px] font-medium text-[var(--ink-primary)] bg-transparent"
            />
          </div>

          <div className="px-4 py-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="bio" className="text-[14px] font-medium text-[var(--ink-secondary)]">
                简介
              </label>
              <span className="text-[12px] text-[var(--ink-muted)] tabular-nums">
                {bio.length} / 120
              </span>
            </div>
            <textarea
              id="bio"
              rows={2}
              maxLength={120}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="写一句个人简介"
              className="w-full text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] bg-transparent resize-none leading-relaxed"
            />
          </div>

          <div className="px-4 py-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-medium text-[var(--ink-secondary)]">偏好风格</span>
              <span className="text-[12px] text-[var(--ink-muted)] tabular-nums">
                {styleTags.length} / 4
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STYLE_OPTIONS.map((tag) => {
                const active = styleTags.includes(tag)
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleStyle(tag)}
                    className={`px-3 h-10 rounded-full text-[12px] font-semibold press-scale ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] border border-[rgba(240,68,35,0.28)]'
                        : 'bg-[var(--bg-recessed)] text-[var(--ink-secondary)] border border-transparent'
                    }`}
                  >
                    {tag}
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        <section className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(user.email)
              showToast('已复制邮箱')
            }}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-2 min-h-12"
          >
            <span className="text-[14px] font-medium text-[var(--ink-secondary)]">账户邮箱</span>
            <span className="flex items-center gap-1.5 text-[14px] text-[var(--ink-primary)]">
              <span>{user.email}</span>
              <Copy size={14} className="text-[var(--ink-muted)]" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-2 min-h-12"
          >
            <span className="text-[14px] font-medium text-[var(--ink-secondary)]">创作线路与配置</span>
            <span className="flex items-center gap-1 text-[14px] text-[var(--ink-primary)]">
              <span>{user.boundGroupName}</span>
              <ChevronRight size={16} className="text-[var(--ink-muted)]" />
            </span>
          </button>
        </section>

        <button
          type="button"
          onClick={() => {
            logout()
            showToast('已退出登录')
            navigate('/auth?mode=login')
          }}
          className="w-full h-12 rounded-full border border-[var(--status-danger)]/35 text-[var(--status-danger)] font-medium text-[14px]"
        >
          退出登录
        </button>
      </main>
    </div>
  )
}

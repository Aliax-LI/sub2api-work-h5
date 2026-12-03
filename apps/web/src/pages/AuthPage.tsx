import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react'
import { useAppStore } from '../stores/useAppStore'
import { BottomSheet } from '../components/BottomSheet'
import { SegmentedControl } from '../components/SegmentedControl'

export function AuthPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const mode = params.get('mode') === 'register' ? 'register' : 'login'

  const { login, register, sendVerifyCode, showToast } = useAppStore()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [verifyCode, setVerifyCode] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [agreed, setAgreed] = useState(true)
  const [countdown, setCountdown] = useState(0)
  const [sendingCode, setSendingCode] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [fieldError, setFieldError] = useState('')
  const [legalDoc, setLegalDoc] = useState<null | 'terms' | 'privacy'>(null)

  useEffect(() => {
    if (countdown <= 0) return
    const timer = window.setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [countdown])

  const switchMode = (next: 'login' | 'register') => {
    setFieldError('')
    setParams({ mode: next }, { replace: true })
  }

  const handleSendCode = async () => {
    if (!email.includes('@')) {
      setFieldError('请输入正确的邮箱地址')
      return
    }
    if (sendingCode || countdown > 0) return
    setFieldError('')
    setSendingCode(true)
    const res = await sendVerifyCode(email)
    setSendingCode(false)
    if (!res.ok) {
      setFieldError(res.error || '验证码发送失败')
      return
    }
    setCountdown(res.countdown || 60)
    showToast('验证码已发送至邮箱', 'success')
  }

  const canSubmit =
    !submitting &&
    email.trim().length > 0 &&
    password.length >= 6 &&
    (mode === 'login' || verifyCode.trim().length >= 4)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    if (!email.includes('@')) {
      setFieldError('请输入有效的邮箱地址')
      return
    }
    if (password.length < 6) {
      setFieldError('密码至少 6 位')
      return
    }
    if (mode === 'register' && verifyCode.trim().length < 4) {
      setFieldError('请输入邮箱验证码')
      return
    }
    if (!agreed) {
      setFieldError('请勾选同意用户协议与隐私政策')
      return
    }
    setFieldError('')
    setSubmitting(true)
    if (mode === 'login') {
      const res = await login(email, password)
      setSubmitting(false)
      if (!res.ok) {
        setFieldError(res.error || '登录失败，请检查账号或密码')
        return
      }
      showToast('欢迎回来', 'success')
    } else {
      const res = await register(email, password, verifyCode)
      setSubmitting(false)
      if (!res.ok) {
        setFieldError(res.error || '注册失败')
        return
      }
      showToast('注册成功，已自动绑定光匣密钥', 'success')
    }
    navigate('/', { replace: true })
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)] relative">
      <header
        className="shrink-0 px-3.5 pb-2 flex items-center"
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
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-5 flex flex-col justify-center pb-10">
        <div className="space-y-6">
          <div className="flex items-center gap-3.5">
            <img src="/icon.svg" alt="光匣" className="w-12 h-12 rounded-[14px] shadow-sm" />
            <div>
              <h1 className="text-[24px] font-bold tracking-tight text-[var(--ink-primary)]">光匣</h1>
              <p className="text-[13px] text-[var(--ink-secondary)]">把脑海里的光，做成照片</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <SegmentedControl
              fullWidth
              value={mode}
              onChange={(val) => switchMode(val)}
              options={[
                { value: 'login', label: '登录' },
                { value: 'register', label: '注册' },
              ]}
            />

            <div className="h-12 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] px-3.5 flex items-center gap-2.5">
              <Mail size={18} className="text-[var(--ink-muted)] shrink-0" />
              <input
                type="email"
                aria-label="邮箱地址"
                value={email}
                onChange={(e) => {
                  setFieldError('')
                  setEmail(e.target.value)
                }}
                placeholder="邮箱地址"
                className="flex-1 bg-transparent text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
            </div>

            {mode === 'register' && (
              <div className="flex items-center gap-2">
                <div className="flex-1 h-12 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3.5 flex items-center gap-2.5">
                  <ShieldCheck size={18} className="text-[var(--ink-muted)] shrink-0" />
                  <input
                    type="text"
                    aria-label="邮箱验证码"
                    inputMode="numeric"
                    maxLength={8}
                    value={verifyCode}
                    onChange={(e) => {
                      setFieldError('')
                      setVerifyCode(e.target.value)
                    }}
                    placeholder="验证码"
                    className="flex-1 bg-transparent text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                  />
                </div>
                <button
                  type="button"
                  disabled={countdown > 0}
                  onClick={handleSendCode}
                  className={`h-12 px-4 rounded-2xl text-[13px] font-medium shrink-0 tabular-nums ${
                    countdown > 0
                      ? 'bg-[var(--bg-recessed)] text-[var(--ink-muted)]'
                      : 'bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--ink-primary)]'
                  }`}
                >
                  {countdown > 0 ? `${countdown}s` : '获取验证码'}
                </button>
              </div>
            )}

            <div className="h-12 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3.5 flex items-center gap-2.5">
              <Lock size={18} className="text-[var(--ink-muted)] shrink-0" />
              <input
                type={showPwd ? 'text' : 'password'}
                aria-label="登录密码"
                value={password}
                onChange={(e) => {
                  setFieldError('')
                  setPassword(e.target.value)
                }}
                placeholder={mode === 'login' ? '密码' : '设置密码（至少 6 位）'}
                className="flex-1 bg-transparent text-[16px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
              <button
                type="button"
                aria-label="切换密码显示"
                onClick={() => setShowPwd((v) => !v)}
                className="w-11 h-11 -mr-2 flex items-center justify-center text-[var(--ink-muted)]"
              >
                {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            {fieldError && (
              <p role="alert" className="text-[13px] text-[var(--status-danger)] px-1">
                {fieldError}
              </p>
            )}

            <button
              type="submit"
              className={`w-full h-12 rounded-full font-semibold text-[15px] transition-all mt-1 press-scale ${
                canSubmit
                  ? 'bg-[var(--obsidian)] active:bg-[var(--obsidian-pressed)] text-white shadow-[var(--shadow-card)]'
                  : 'bg-[var(--bg-pressed)] text-[var(--ink-secondary)]'
              }`}
            >
              {mode === 'login' ? '登录' : '注册'}
            </button>

            <div className="flex items-center gap-2 pt-1 text-[13px] text-[var(--ink-secondary)]">
              <input
                id="agree-terms"
                type="checkbox"
                checked={agreed}
                onChange={(e) => {
                  setFieldError('')
                  setAgreed(e.target.checked)
                }}
                className="w-4 h-4 accent-[var(--accent)]"
              />
              <label htmlFor="agree-terms" className="cursor-pointer">
                同意
              </label>
              <button
                type="button"
                onClick={() => setLegalDoc('terms')}
                className="text-[var(--ink-primary)] underline underline-offset-2"
              >
                用户协议
              </button>
              <span>与</span>
              <button
                type="button"
                onClick={() => setLegalDoc('privacy')}
                className="text-[var(--ink-primary)] underline underline-offset-2"
              >
                隐私政策
              </button>
            </div>
          </form>
        </div>
      </main>

      <BottomSheet
        open={Boolean(legalDoc)}
        onClose={() => setLegalDoc(null)}
        title={legalDoc === 'terms' ? '用户协议' : '隐私政策'}
        footer={
          <button
            type="button"
            onClick={() => {
              setAgreed(true)
              setLegalDoc(null)
            }}
            className="w-full h-12 rounded-full bg-[var(--obsidian)] text-white text-[14px] font-semibold press-scale"
          >
            同意并继续
          </button>
        }
      >
        <p className="text-[14px] text-[var(--ink-secondary)] leading-relaxed">
          {legalDoc === 'terms'
            ? '使用光匣服务即表示你同意合法合规地创作和分享影像内容，作品版权与创作消耗按账号所属线路计费。'
            : '你上传的参考图仅用于当次生成任务，个人作品集与历史记录默认仅自己可见，发布到广场时仅公开你选定的成片与描述。'}
        </p>
      </BottomSheet>
    </div>
  )
}

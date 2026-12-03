import { useEffect, useState } from 'react'
import { Download, MoreHorizontal, PlusSquare, Share, Smartphone } from 'lucide-react'
import { useAppStore } from '../stores/useAppStore'
import { BottomSheet } from './BottomSheet'
import { SegmentedControl } from './SegmentedControl'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function detectPlatform() {
  if (typeof navigator === 'undefined') {
    return { os: 'ios' as const, isWeChat: false, isStandalone: false }
  }
  const ua = navigator.userAgent.toLowerCase()
  const isWeChat = /micromessenger/.test(ua)
  const isIOS = /iphone|ipad|ipod/.test(ua)
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  return { os: isIOS ? ('ios' as const) : ('android' as const), isWeChat, isStandalone }
}

export function PwaGuideSheet() {
  const { pwaSheetOpen, setPwaSheetOpen, showToast } = useAppStore()
  const detected = detectPlatform()
  const [platform, setPlatform] = useState<'ios' | 'android'>(detected.os)
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const handleInstallPrompt = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt()
      const res = await deferredPrompt.userChoice
      setDeferredPrompt(null)
      if (res.outcome === 'accepted') {
        setPwaSheetOpen(false)
        showToast('光匣已添加到主屏幕', 'success')
      }
      return
    }
    showToast('请按下方步骤点击浏览器菜单安装', 'default')
  }

  return (
    <BottomSheet
      open={pwaSheetOpen}
      onClose={() => setPwaSheetOpen(false)}
      title="添加到手机桌面"
      subtitle="全屏启动，直达相册传图与作品画廊"
      footer={
        platform === 'android' && deferredPrompt ? (
          <button
            type="button"
            onClick={handleInstallPrompt}
            className="w-full h-12 rounded-[14px] bg-[var(--obsidian)] text-white text-[14px] font-semibold flex items-center justify-center gap-2 press-scale"
          >
            <Download className="w-4 h-4" />
            <span>立即安装到桌面</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setPwaSheetOpen(false)}
            className="w-full h-12 rounded-[14px] bg-[var(--obsidian)] text-white text-[14px] font-semibold press-scale"
          >
            我知道了
          </button>
        )
      }
    >
      <div className="space-y-4">
        <SegmentedControl
          fullWidth
          value={platform}
          onChange={setPlatform}
          options={[
            { value: 'ios', label: 'iPhone · Safari' },
            { value: 'android', label: 'Android · Chrome' },
          ]}
        />

        {detected.isWeChat && (
          <div className="px-3.5 py-2.5 rounded-[14px] bg-[var(--accent-soft)] border border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-primary)]">
            若当前在微信内打开，请先点右上角「···」选择在浏览器中打开，再添加到主屏幕。
          </div>
        )}

        {platform === 'ios' ? (
          <div className="space-y-2.5">
            <div className="p-3.5 rounded-[16px] bg-[var(--bg-recessed)] flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-[var(--obsidian)] text-white text-[12px] font-bold font-mono-num flex items-center justify-center shrink-0">
                1
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                  <Share className="w-4 h-4 text-[var(--accent)]" />
                  <span>轻点底部 Safari「分享」图标</span>
                </p>
              </div>
            </div>
            <div className="p-3.5 rounded-[16px] bg-[var(--bg-recessed)] flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-[var(--obsidian)] text-white text-[12px] font-bold font-mono-num flex items-center justify-center shrink-0">
                2
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                  <PlusSquare className="w-4 h-4 text-[var(--ink-primary)]" />
                  <span>下滑找到并点击「添加到主屏幕」</span>
                </p>
              </div>
            </div>
            <div className="p-3.5 rounded-[16px] bg-[var(--bg-recessed)] flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-[var(--obsidian)] text-white text-[12px] font-bold font-mono-num flex items-center justify-center shrink-0">
                3
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-[var(--ink-primary)]" />
                  <span>点右上角「添加」，从桌面图标秒开光匣</span>
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="p-3.5 rounded-[16px] bg-[var(--bg-recessed)] flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-[var(--obsidian)] text-white text-[12px] font-bold font-mono-num flex items-center justify-center shrink-0">
                1
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                  <MoreHorizontal className="w-4 h-4 text-[var(--ink-primary)]" />
                  <span>点击浏览器右上角「⋮」菜单</span>
                </p>
              </div>
            </div>
            <div className="p-3.5 rounded-[16px] bg-[var(--bg-recessed)] flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-[var(--obsidian)] text-white text-[12px] font-bold font-mono-num flex items-center justify-center shrink-0">
                2
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                  <Download className="w-4 h-4 text-[var(--accent)]" />
                  <span>选择「安装应用」或「添加到主屏幕」</span>
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  )
}

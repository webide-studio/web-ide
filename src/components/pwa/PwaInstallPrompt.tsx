import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

export function PwaInstallPrompt() {
  const { t } = useTranslation()
  const [deferredPrompt, setDeferredPrompt] = useState<InstallPromptEvent | null>(null)

  useEffect(() => {
    const onBeforeInstall = (event: Event) => { event.preventDefault(); setDeferredPrompt(event as InstallPromptEvent) }
    const onInstalled = () => setDeferredPrompt(null)
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => { window.removeEventListener('beforeinstallprompt', onBeforeInstall); window.removeEventListener('appinstalled', onInstalled) }
  }, [])

  if (!deferredPrompt) return null
  const install = async () => { await deferredPrompt.prompt(); await deferredPrompt.userChoice; setDeferredPrompt(null) }
  return <aside className="ui-dialog fixed bottom-9 left-4 z-40 w-[min(340px,calc(100vw_-_32px))] animate-[ui-enter_220ms_ease-out] rounded-xl p-4" role="dialog" aria-modal="false" aria-label={t('pwa.installTitle')}>
    <div className="flex items-start gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#8062fa]/20 text-lg text-[#c2b3ff]">⌘</span><div><h2 className="text-sm font-bold text-[#f0f3ff]">{t('pwa.installTitle')}</h2><p className="mt-1 text-xs leading-5 text-[#aab4cc]">{t('pwa.installDescription')}</p></div></div>
    <div className="mt-4 flex justify-end gap-2"><button className="ui-control px-3 py-2 text-xs text-[#b4bed7]" onClick={() => setDeferredPrompt(null)}>{t('pwa.dismiss')}</button><button className="ui-button-primary px-3 py-2 text-xs" onClick={() => void install()}>{t('pwa.installAction')}</button></div>
  </aside>
}

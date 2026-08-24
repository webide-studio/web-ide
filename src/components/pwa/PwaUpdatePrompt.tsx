import { useRegisterSW } from 'virtual:pwa-register/react'
import { useTranslation } from 'react-i18next'

export function PwaUpdatePrompt() {
  const { t } = useTranslation()
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW()
  const visible = needRefresh || offlineReady

  if (!visible) return null

  const dismiss = () => { setNeedRefresh(false); setOfflineReady(false) }
  return <aside className="ui-dialog fixed bottom-9 right-4 z-40 w-[min(360px,calc(100vw_-_32px))] animate-[ui-enter_220ms_ease-out] rounded-xl p-4" role="status" aria-live="polite">
    <div className="flex gap-3"><span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-[#8062fa]/20 text-[#c2b3ff]">⌘</span><div><h2 className="text-sm font-bold text-[#f0f3ff]">{needRefresh ? t('pwa.updateTitle') : t('pwa.offlineTitle')}</h2><p className="mt-1 text-xs leading-5 text-[#aab4cc]">{needRefresh ? t('pwa.updateDescription') : t('pwa.offlineDescription')}</p></div></div>
    <div className="mt-4 flex justify-end gap-2"><button className="ui-control px-3 py-2 text-xs text-[#b4bed7]" onClick={dismiss}>{t('pwa.dismiss')}</button>{needRefresh && <button className="ui-button-primary px-3 py-2 text-xs" onClick={() => void updateServiceWorker(true)}>{t('pwa.updateAction')}</button>}</div>
  </aside>
}

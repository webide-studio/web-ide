import { GitBranch, MagnifyingGlass, Planet, Play, Sparkle, SquaresFour } from '@phosphor-icons/react'
import { useTranslation } from 'react-i18next'

type TopbarProps = { onOpenExplorer: () => void; onOpenPalette: () => void; onRun: () => void; onSwitchToSolo: () => void }

export function Topbar({ onOpenExplorer, onOpenPalette, onRun, onSwitchToSolo }: TopbarProps) {
  const { t, i18n } = useTranslation()
  return <div role="banner" className="workbench-topbar col-span-full z-10 flex h-[54px] items-center gap-[14px] border-b border-line bg-canvas/85 px-[15px] shadow-[0_10px_28px_rgba(3,6,14,.35)] backdrop-blur-xl max-[760px]:h-[52px] max-[760px]:gap-2 max-[760px]:px-[11px]">
    <button className="flex min-w-[92px] items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent max-[760px]:min-w-0" onClick={onOpenExplorer} title={t('aria.explorer')}>
      <span className="brand-mark grid size-7 place-items-center rounded-lg border border-edge bg-raised text-accent shadow-[inset_0_1px_0_rgba(255,255,255,.06)]"><Planet size={16} weight="fill" /></span>
      <span className="text-[17px] font-bold tracking-[-0.03em] text-ink">orbit</span>
    </button>
    <div className="ui-glass rounded-lg px-2.5 py-1 font-mono text-[10px] text-dim max-[760px]:hidden">{t('workspace')} <i className="font-normal not-italic text-faint">/</i> <strong className="font-normal text-ink">{t('project')}</strong></div>
    <button className="ui-control ml-auto flex h-[33px] w-[min(390px,35vw)] items-center gap-2 bg-deep/70 px-2.5 text-left text-[11px] text-dim hover:bg-panel max-[760px]:ml-0 max-[760px]:w-auto max-[760px]:flex-1" onClick={onOpenPalette}><MagnifyingGlass size={13} /><span className="flex-1 max-[760px]:hidden">{t('search')}</span><kbd className="rounded-md border border-line bg-raised px-1.5 py-0.5 font-mono text-[9px] text-dim max-[760px]:hidden">⌘ K</kbd></button>
    <button className="ui-button-primary px-3 py-[7px] text-[11px] max-[760px]:px-2.5" onClick={onRun}><Play size={10} weight="fill" />{t('run')}</button>
    <button className="ui-control border-accent/25 px-2 py-1 font-mono text-[9px] text-accent hover:border-accent/50 hover:bg-accent/10" onClick={onSwitchToSolo} title={t('modes.solo')}><Sparkle size={10} weight="fill" className="mr-1 inline align-[-1px]" />{t('modes.solo')}</button>
    <button className="ui-control min-w-7 p-1 font-mono text-[10px] text-dim" onClick={() => void i18n.changeLanguage(i18n.language.startsWith('zh') ? 'en' : 'zh')}>{i18n.language.startsWith('zh') ? 'EN' : '中'}</button>
    <span className="avatar grid size-7 place-items-center rounded-lg border border-edge bg-gradient-to-br from-[#243149] to-[#131a28] font-mono text-[9px] font-bold text-accent max-[760px]:hidden" aria-hidden="true">DA</span>
  </div>
}

const railBase = 'ui-control relative grid size-10 place-items-center rounded-lg'

export function ActivityRail({ onOpenPalette, onOpenExplorer, onOpenGit, onOpenAi }: { onOpenPalette: () => void; onOpenExplorer: () => void; onOpenGit: () => void; onOpenAi: () => void }) {
  const { t } = useTranslation()
  return <nav className="activity-rail row-start-2 flex flex-col items-center gap-1.5 border-r border-line pt-2 max-[760px]:hidden">
    <button className={`${railBase} text-accent before:absolute before:-left-1.5 before:h-5 before:w-0.5 before:rounded-full before:bg-accent hover:text-accent-bright`} aria-label={t('aria.explorer')} title={t('aria.explorer')} onClick={onOpenExplorer}><SquaresFour size={19} /></button>
    <button className={`${railBase} text-faint hover:text-ink`} onClick={onOpenPalette} aria-label={t('aria.search')} title={t('aria.search')}><MagnifyingGlass size={19} /></button>
    <button className={`${railBase} text-faint hover:text-ink`} onClick={onOpenGit} aria-label={t('aria.sourceControl')} title={t('aria.sourceControl')}><GitBranch size={19} /></button>
    <span className="flex-1" />
    <button className={`${railBase} mb-2 text-faint hover:text-ink`} onClick={onOpenAi} aria-label={t('ai.title')} title={t('ai.title')}><Sparkle size={19} /></button>
  </nav>
}

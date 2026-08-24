import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { listGitHubWorkflowRuns } from '../../services/githubActionsClient'
import type { GitHubWorkflowRun } from '../../types/github'

export function GitHubActions() {
  const { t } = useTranslation()
  const [repository, setRepository] = useState('')
  const [token, setToken] = useState('')
  const [runs, setRuns] = useState<GitHubWorkflowRun[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const load = async () => { setLoading(true); setError(null); try { setRuns(await listGitHubWorkflowRuns(repository, token)) } catch (reason) { setError(t(`github.errors.${reason instanceof Error ? reason.message : 'requestFailed'}`)) } finally { setLoading(false) } }
  return <section className="border-b border-[#242c43] p-3"><h2 className="m-0 font-mono text-[9px] font-normal tracking-[.08em] text-[#9ba7c3]">{t('github.actions')}</h2><p className="mb-2 mt-1 text-[10px] leading-4 text-[#7f8da9]">{t('github.sessionOnly')}</p><input className="mb-1 w-full rounded border border-[#2e3957] bg-[#0a0f1d] px-2 py-1.5 font-mono text-[10px] text-[#edf1ff] outline-none focus:border-[#a68cff]" value={repository} onChange={(event) => setRepository(event.target.value)} placeholder={t('github.repository')} /><input className="w-full rounded border border-[#2e3957] bg-[#0a0f1d] px-2 py-1.5 font-mono text-[10px] text-[#edf1ff] outline-none focus:border-[#a68cff]" type="password" value={token} onChange={(event) => setToken(event.target.value)} placeholder={t('github.token')} /><button className="ui-control mt-2 w-full border-[#4f5c80] px-2 py-1.5 text-[10px] text-[#c9bdff]" disabled={loading} onClick={() => void load()}>{loading ? t('github.loading') : t('github.loadActions')}</button>{error && <p className="mb-0 mt-2 text-[10px] text-[#ffadba]">{error}</p>}{runs.map((run) => <a className="mt-2 block rounded border border-[#29334e] px-2 py-1.5 text-[10px] text-[#cbd4e9] hover:border-[#8f79ed]" key={run.id} href={run.url} target="_blank" rel="noreferrer"><b className={run.conclusion === 'success' ? 'text-[#6ee4b5]' : run.conclusion === 'failure' ? 'text-[#ff9bad]' : 'text-[#f1c37e]'}>●</b> {run.name}<span className="float-right font-mono text-[#8390ac]">{run.branch}</span></a>)}</section>
}

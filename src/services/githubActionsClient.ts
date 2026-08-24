import type { GitHubWorkflowRun } from '../types/github'

type ApiRun = { id: number; name: string; head_branch: string; status: GitHubWorkflowRun['status']; conclusion: string | null; html_url: string; updated_at: string }

function parseRepository(repository: string) {
  const normalized = repository.trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '')
  if (!/^[\w.-]+\/[\w.-]+$/.test(normalized)) throw new Error('invalidRepository')
  return normalized
}

export async function listGitHubWorkflowRuns(repository: string, token: string): Promise<GitHubWorkflowRun[]> {
  if (!token.trim()) throw new Error('tokenRequired')
  const response = await fetch(`https://api.github.com/repos/${parseRepository(repository)}/actions/runs?per_page=8`, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token.trim()}`, 'X-GitHub-Api-Version': '2026-03-10' },
  })
  if (response.status === 401 || response.status === 403) throw new Error('authorizationFailed')
  if (response.status === 404) throw new Error('repositoryNotFound')
  if (!response.ok) throw new Error('requestFailed')
  const payload = await response.json() as { workflow_runs?: ApiRun[] }
  return (payload.workflow_runs ?? []).map((run) => ({ id: run.id, name: run.name, branch: run.head_branch, status: run.status, conclusion: run.conclusion, url: run.html_url, updatedAt: run.updated_at }))
}

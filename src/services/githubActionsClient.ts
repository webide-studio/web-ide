import type { GitHubWorkflowJob, GitHubWorkflowRun } from '../types/github'

export const defaultApiBase = 'https://api.github.com'

export type ListRunsOptions = {
  perPage?: number
  branch?: string
  /** BFF 反代地址（如 https://bff.example.com/api/github），设置后走会话 Cookie 认证。 */
  baseUrl?: string
}

export type RunJobsOptions = {
  perPage?: number
  baseUrl?: string
}

type ApiRun = {
  id: number
  name: string | null
  display_title?: string | null
  run_number: number
  event: string
  head_branch: string | null
  head_sha: string
  status: GitHubWorkflowRun['status']
  conclusion: string | null
  html_url: string
  run_started_at: string | null
  updated_at: string
}

type ApiStep = {
  number: number
  name: string
  status: GitHubWorkflowJob['status']
  conclusion: string | null
}

type ApiJob = {
  id: number
  name: string
  status: GitHubWorkflowJob['status']
  conclusion: string | null
  started_at: string | null
  completed_at: string | null
  html_url: string
  steps?: ApiStep[]
}

export function parseRepository(repository: string) {
  const normalized = repository
    .trim()
    .replace(/^https:\/\/github\.com\//, '')
    .replace(/\.git$/, '')
  if (!/^[\w.-]+\/[\w.-]+$/.test(normalized)) throw new Error('invalidRepository')
  return normalized
}

function apiBase(baseUrl?: string) {
  return (baseUrl?.trim() || defaultApiBase).replace(/\/$/, '')
}

function headers(token: string) {
  const base: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2026-03-10',
  }
  if (token.trim()) base.Authorization = `Bearer ${token.trim()}`
  return base
}

async function fetchGitHub(path: string, token: string, baseUrl?: string, signal?: AbortSignal): Promise<Response> {
  try {
    return await fetch(`${apiBase(baseUrl)}${path}`, {
      headers: headers(token),
      credentials: baseUrl?.trim() ? 'include' : 'same-origin',
      signal,
    })
  } catch (error) {
    if ((error as { name?: string })?.name === 'AbortError') throw error
    throw new Error('networkError', { cause: error })
  }
}

function assertOk(response: Response, notFoundError: 'repositoryNotFound' | 'logNotFound') {
  if (response.status === 401 || response.status === 403) {
    if (response.headers.get('x-ratelimit-remaining') === '0') throw new Error('rateLimited')
    throw new Error('authorizationFailed')
  }
  if (response.status === 404) throw new Error(notFoundError)
  if (!response.ok) throw new Error('requestFailed')
}

async function getJson<T>(path: string, search: string, token: string, baseUrl?: string): Promise<T> {
  const response = await fetchGitHub(`${path}${search}`, token, baseUrl)
  assertOk(response, 'repositoryNotFound')
  return (await response.json()) as T
}

function mapRun(run: ApiRun): GitHubWorkflowRun {
  return {
    id: run.id,
    name: run.name || run.display_title || '',
    runNumber: run.run_number,
    event: run.event,
    branch: run.head_branch ?? '',
    headSha: run.head_sha,
    status: run.status,
    conclusion: run.conclusion,
    url: run.html_url,
    startedAt: run.run_started_at,
    updatedAt: run.updated_at,
  }
}

function clampPerPage(perPage: number | undefined, fallback: number) {
  if (!perPage) return fallback
  return Math.min(Math.max(Math.trunc(perPage), 1), 100)
}

export async function listGitHubWorkflowRuns(
  repository: string,
  token: string,
  options: ListRunsOptions = {},
): Promise<GitHubWorkflowRun[]> {
  if (!token.trim() && !options.baseUrl?.trim()) throw new Error('tokenRequired')
  const search = new URLSearchParams({ per_page: String(clampPerPage(options.perPage, 8)) })
  if (options.branch?.trim()) search.set('branch', options.branch.trim())
  const payload = await getJson<{ workflow_runs?: ApiRun[] }>(
    `/repos/${parseRepository(repository)}/actions/runs`,
    `?${search}`,
    token,
    options.baseUrl,
  )
  return (payload.workflow_runs ?? []).map(mapRun)
}

export async function listWorkflowRunJobs(
  repository: string,
  runId: number,
  token: string,
  options: RunJobsOptions = {},
): Promise<GitHubWorkflowJob[]> {
  const search = new URLSearchParams({ per_page: String(clampPerPage(options.perPage, 20)) })
  const payload = await getJson<{ jobs?: ApiJob[] }>(
    `/repos/${parseRepository(repository)}/actions/runs/${runId}/jobs`,
    `?${search}`,
    token,
    options.baseUrl,
  )
  return (payload.jobs ?? []).map((job) => ({
    id: job.id,
    name: job.name,
    status: job.status,
    conclusion: job.conclusion,
    startedAt: job.started_at,
    completedAt: job.completed_at,
    url: job.html_url,
    steps: (job.steps ?? []).map((step) => ({
      number: step.number,
      name: step.name,
      status: step.status,
      conclusion: step.conclusion,
    })),
  }))
}

export type StreamJobLogOptions = {
  baseUrl?: string
  signal?: AbortSignal
}

/**
 * 流式读取单个 job 的日志（`/actions/jobs/{id}/logs`，302 跟随到日志正文）。
 * 每收到一段文本就回调 onChunk；解析完成返回完整文本。AbortError 原样抛出。
 */
export async function streamJobLog(
  repository: string,
  jobId: number,
  token: string,
  onChunk: (chunk: string) => void,
  options: StreamJobLogOptions = {},
): Promise<string> {
  const response = await fetchGitHub(
    `/repos/${parseRepository(repository)}/actions/jobs/${jobId}/logs`,
    token,
    options.baseUrl,
    options.signal,
  )
  assertOk(response, 'logNotFound')
  if (!response.body) {
    const text = await response.text()
    onChunk(text)
    return text
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let full = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    const chunk = decoder.decode(value, { stream: true })
    if (chunk) {
      full += chunk
      onChunk(chunk)
    }
  }
  const tail = decoder.decode()
  if (tail) {
    full += tail
    onChunk(tail)
  }
  return full
}

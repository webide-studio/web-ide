import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GitHubWorkflowJob, GitHubWorkflowRun } from '../../types/github'
import { agentGithubTools, executeAgentGithubTool, type GitHubConnection } from './githubTools'
import { listGitHubWorkflowRuns, listWorkflowRunJobs, streamJobLog } from '../githubActionsClient'

vi.mock('../githubActionsClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../githubActionsClient')>()),
  listGitHubWorkflowRuns: vi.fn(),
  listWorkflowRunJobs: vi.fn(),
  streamJobLog: vi.fn(),
}))

const listRuns = vi.mocked(listGitHubWorkflowRuns)
const listJobs = vi.mocked(listWorkflowRunJobs)
const streamLog = vi.mocked(streamJobLog)

const connection: GitHubConnection = { repository: 'a/b', token: 'token-1' }

const run: GitHubWorkflowRun = {
  id: 7,
  name: 'Quality',
  runNumber: 42,
  event: 'push',
  branch: 'main',
  headSha: 'abc123',
  status: 'completed',
  conclusion: 'failure',
  url: 'https://github.com/a/b/actions/runs/7',
  startedAt: '2026-08-24T00:00:00Z',
  updatedAt: '2026-08-24T00:05:00Z',
}

const job: GitHubWorkflowJob = {
  id: 99,
  name: 'build',
  status: 'completed',
  conclusion: 'failure',
  startedAt: '2026-08-24T00:00:00Z',
  completedAt: '2026-08-24T00:03:00Z',
  url: 'https://github.com/a/b/actions/runs/7/job/99',
  steps: [
    { number: 1, name: 'Set up job', status: 'completed', conclusion: 'success' },
    { number: 2, name: 'Lint', status: 'completed', conclusion: 'failure' },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('agentGithubTools catalog', () => {
  it('exposes three read-only tools with JSON Schema inputs', () => {
    expect(agentGithubTools.map((tool) => tool.name)).toEqual([
      'github_actions_runs',
      'github_actions_jobs',
      'github_actions_job_log',
    ])
    expect(agentGithubTools.every((tool) => tool.destructive !== true)).toBe(true)
    expect(agentGithubTools.every((tool) => tool.inputSchema.type === 'object')).toBe(true)
  })
})

describe('github_actions_runs', () => {
  it('lists runs through the connected credentials and clamps the limit', async () => {
    listRuns.mockResolvedValue([run])
    const result = await executeAgentGithubTool('github_actions_runs', { limit: 500 }, connection)
    expect(result).toEqual({
      ok: true,
      data: { repository: 'a/b', runs: [run] },
    })
    expect(listRuns).toHaveBeenCalledWith('a/b', 'token-1', { branch: undefined, perPage: 20 })
  })

  it('honors branch filters and repository overrides', async () => {
    listRuns.mockResolvedValue([])
    await executeAgentGithubTool(
      'github_actions_runs',
      { branch: 'feat/x', repository: 'https://github.com/c/d.git' },
      connection,
    )
    expect(listRuns).toHaveBeenCalledWith('c/d', 'token-1', { branch: 'feat/x', perPage: 10 })
  })

  it.each([
    [new Error('tokenRequired'), 'precondition_failed'],
    [new Error('invalidRepository'), 'invalid_input'],
    [new Error('authorizationFailed'), 'unauthorized'],
    [new Error('rateLimited'), 'rate_limited'],
    [new Error('networkError'), 'remote_error'],
  ])('maps %s to a structured error', async (reason, code) => {
    listRuns.mockRejectedValue(reason)
    const result = await executeAgentGithubTool('github_actions_runs', {}, connection)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe(code)
      expect(result.error.details?.reason).toBe((reason as Error).message)
    }
  })
})

describe('github_actions_jobs', () => {
  it('returns compact jobs with steps but no timestamps or urls', async () => {
    listJobs.mockResolvedValue([job])
    const result = await executeAgentGithubTool('github_actions_jobs', { run_id: 7 }, connection)
    expect(result).toEqual({
      ok: true,
      data: {
        runId: 7,
        jobs: [
          {
            id: 99,
            name: 'build',
            status: 'completed',
            conclusion: 'failure',
            steps: [
              { name: 'Set up job', status: 'completed', conclusion: 'success' },
              { name: 'Lint', status: 'completed', conclusion: 'failure' },
            ],
          },
        ],
      },
    })
  })

  it('rejects missing run ids before any request', async () => {
    const result = await executeAgentGithubTool('github_actions_jobs', {}, connection)
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } })
    expect(listJobs).not.toHaveBeenCalled()
  })

  it('maps log expiry style misses to not_found', async () => {
    listJobs.mockRejectedValue(new Error('repositoryNotFound'))
    const result = await executeAgentGithubTool('github_actions_jobs', { run_id: 7 }, connection)
    expect(result).toMatchObject({ ok: false, error: { code: 'not_found' } })
  })
})

describe('github_actions_job_log', () => {
  it('strips ANSI escapes and returns the tail excerpt', async () => {
    const raw = '\u001b[31mold failure line\u001b[0m\n##[error]Process completed with exit code 1.\n'
    streamLog.mockImplementation(async (_repository, _jobId, _token, onChunk) => {
      onChunk('\u001b[31mold failure line\u001b[0m\n')
      onChunk('##[error]Process completed with exit code 1.\n')
      return ''
    })
    const result = await executeAgentGithubTool('github_actions_job_log', { job_id: 99 }, connection)
    expect(result).toEqual({
      ok: true,
      data: {
        jobId: 99,
        totalChars: raw.length,
        truncated: false,
        excerpt: 'old failure line\n##[error]Process completed with exit code 1.\n',
      },
    })
  })

  it('marks oversized logs as truncated and keeps only the tail', async () => {
    streamLog.mockImplementation(async (_repository, _jobId, _token, onChunk) => {
      onChunk('x'.repeat(600) + 'TAIL')
      return ''
    })
    const result = await executeAgentGithubTool('github_actions_job_log', { job_id: 99, max_chars: 500 }, connection)
    expect(result).toEqual({
      ok: true,
      data: { jobId: 99, totalChars: 604, truncated: true, excerpt: 'x'.repeat(496) + 'TAIL' },
    })
  })

  it('rejects missing job ids before any request', async () => {
    const result = await executeAgentGithubTool('github_actions_job_log', {}, connection)
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } })
    expect(streamLog).not.toHaveBeenCalled()
  })
})

describe('unknown tools', () => {
  it('reports unsupported_tool for non-GitHub names', async () => {
    const result = await executeAgentGithubTool('workspace_write_file', {}, connection)
    expect(result).toMatchObject({ ok: false, error: { code: 'unsupported_tool' } })
  })
})

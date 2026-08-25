import { afterEach, describe, expect, it, vi } from 'vitest'
import { listGitHubWorkflowRuns, listWorkflowRunJobs, streamJobLog } from './githubActionsClient'

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers })
}

const sampleRun = {
  id: 7,
  name: null,
  display_title: 'Quality',
  run_number: 42,
  event: 'push',
  head_branch: 'main',
  head_sha: 'abc123',
  status: 'completed',
  conclusion: 'success',
  html_url: 'https://github.com/a/b/actions/runs/7',
  run_started_at: '2026-08-24T00:00:00Z',
  updated_at: '2026-08-24T00:05:00Z',
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('GitHub Actions client', () => {
  it('normalizes a GitHub URL and maps workflow runs', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ workflow_runs: [sampleRun] }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(listGitHubWorkflowRuns('https://github.com/a/b.git', 'token')).resolves.toEqual([
      expect.objectContaining({
        id: 7,
        name: 'Quality',
        runNumber: 42,
        event: 'push',
        branch: 'main',
        headSha: 'abc123',
        conclusion: 'success',
        startedAt: '2026-08-24T00:00:00Z',
      }),
    ])
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/repos/a/b/actions/runs')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token')
  })

  it('applies pagination and branch filters', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ workflow_runs: [] }))
    vi.stubGlobal('fetch', fetchMock)
    await listGitHubWorkflowRuns('a/b', 'token', { perPage: 30, branch: 'feat/x' })
    expect(fetchMock.mock.calls[0][0]).toContain('per_page=30')
    expect(fetchMock.mock.calls[0][0]).toContain('branch=feat%2Fx')
  })

  it('clamps per page into the GitHub range', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ workflow_runs: [] }))
    vi.stubGlobal('fetch', fetchMock)
    await listGitHubWorkflowRuns('a/b', 'token', { perPage: 500 })
    expect(fetchMock.mock.calls[0][0]).toContain('per_page=100')
  })

  it('requires a token unless a BFF base URL is provided', async () => {
    await expect(listGitHubWorkflowRuns('a/b', '')).rejects.toThrow('tokenRequired')
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ workflow_runs: [] }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(listGitHubWorkflowRuns('a/b', '', { baseUrl: 'https://bff.example.com/api/github' })).resolves.toEqual(
      [],
    )
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toContain('https://bff.example.com/api/github/repos/a/b/actions/runs')
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
  })

  it('rejects invalid repositories before calling GitHub', async () => {
    await expect(listGitHubWorkflowRuns('bad repo', 'token')).rejects.toThrow('invalidRepository')
  })

  it.each([
    [403, { 'x-ratelimit-remaining': '0' }, 'rateLimited'],
    [403, {}, 'authorizationFailed'],
    [401, {}, 'authorizationFailed'],
    [404, {}, 'repositoryNotFound'],
    [500, {}, 'requestFailed'],
  ])('maps HTTP %i to %s', async (status, headers, expected) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, status, headers)))
    await expect(listGitHubWorkflowRuns('a/b', 'token')).rejects.toThrow(expected)
  })

  it('maps network failures to a dedicated error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    await expect(listGitHubWorkflowRuns('a/b', 'token')).rejects.toThrow('networkError')
  })

  it('loads jobs with steps for a run', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        jobs: [
          {
            id: 99,
            name: 'build',
            status: 'completed',
            conclusion: 'failure',
            started_at: '2026-08-24T00:00:00Z',
            completed_at: '2026-08-24T00:03:00Z',
            html_url: 'https://github.com/a/b/actions/runs/7/job/99',
            steps: [
              { number: 1, name: 'Set up job', status: 'completed', conclusion: 'success' },
              { number: 2, name: 'Lint', status: 'completed', conclusion: 'failure' },
            ],
          },
        ],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(listWorkflowRunJobs('a/b', 7, 'token')).resolves.toEqual([
      expect.objectContaining({
        id: 99,
        name: 'build',
        conclusion: 'failure',
        steps: [
          { number: 1, name: 'Set up job', status: 'completed', conclusion: 'success' },
          { number: 2, name: 'Lint', status: 'completed', conclusion: 'failure' },
        ],
      }),
    ])
    expect(fetchMock.mock.calls[0][0]).toContain('/repos/a/b/actions/runs/7/jobs')
  })

  describe('streamJobLog', () => {
    function streamingResponse(chunks: string[], init: ResponseInit = {}) {
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
          controller.close()
        },
      })
      return new Response(body, { status: 200, ...init })
    }

    it('streams chunks in order and resolves with the full text', async () => {
      const received: string[] = []
      const fetchMock = vi.fn().mockResolvedValue(streamingResponse(['##[error]boom', ' done']))
      vi.stubGlobal('fetch', fetchMock)
      await expect(streamJobLog('a/b', 99, 'token', (chunk) => received.push(chunk))).resolves.toBe(
        '##[error]boom done',
      )
      expect(received).toEqual(['##[error]boom', ' done'])
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
      expect(url).toContain('/repos/a/b/actions/jobs/99/logs')
      expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token')
    })

    it('supports BFF base URLs and aborts cleanly', async () => {
      const controller = new AbortController()
      controller.abort()
      const fetchMock = vi.fn().mockRejectedValue(new DOMException('aborted', 'AbortError'))
      vi.stubGlobal('fetch', fetchMock)
      await expect(
        streamJobLog('a/b', 99, '', () => {}, {
          baseUrl: 'https://bff.example.com/api/github',
          signal: controller.signal,
        }),
      ).rejects.toThrow('abort')
      expect(fetchMock.mock.calls[0][0]).toContain('https://bff.example.com/api/github/repos/a/b/actions/jobs/99/logs')
    })

    it.each([
      [404, 'logNotFound'],
      [401, 'authorizationFailed'],
      [500, 'requestFailed'],
    ])('maps log HTTP %i to %s', async (status, expected) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, status)))
      await expect(streamJobLog('a/b', 99, 'token', () => {})).rejects.toThrow(expected)
    })
  })
})

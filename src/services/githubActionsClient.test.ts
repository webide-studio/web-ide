import { describe, expect, it, vi } from 'vitest'
import { listGitHubWorkflowRuns } from './githubActionsClient'

describe('GitHub Actions client', () => {
  it('normalizes a GitHub URL and maps workflow runs', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ workflow_runs: [{ id: 7, name: 'Quality', head_branch: 'main', status: 'completed', conclusion: 'success', html_url: 'https://github.com/a/b/actions/runs/7', updated_at: '2026-08-24T00:00:00Z' }] }), { status: 200 })))
    await expect(listGitHubWorkflowRuns('https://github.com/a/b.git', 'token')).resolves.toEqual([expect.objectContaining({ id: 7, branch: 'main', conclusion: 'success' })])
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/repos/a/b/actions/runs'), expect.any(Object))
  })

  it('rejects invalid repositories before calling GitHub', async () => {
    await expect(listGitHubWorkflowRuns('bad repo', 'token')).rejects.toThrow('invalidRepository')
  })
})

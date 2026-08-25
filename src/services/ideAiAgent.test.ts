import { describe, expect, it, vi } from 'vitest'

const requestAiAgent = vi.hoisted(() => vi.fn())
const createIdeAgentExecutor = vi.hoisted(() => vi.fn())
vi.mock('./ai', () => ({ requestAiAgent }))
vi.mock('./agent', () => ({
  ideAgentTools: [
    { name: 'workspace_read_file', description: 'read', inputSchema: { type: 'object' } },
    { name: 'workspace_write_file', description: 'write', inputSchema: { type: 'object' }, destructive: true },
  ],
  createIdeAgentExecutor,
}))

import { runIdeAiAgent } from './ideAiAgent'

const provider = {
  id: 'p',
  name: 'P',
  protocol: 'openai-compatible' as const,
  baseUrl: 'https://api.example.test/v1',
  model: 'model-a',
}

describe('IDE AI agent bridge', () => {
  it('runs every tool through the caller-owned approver', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: true })
    const dispose = vi.fn()
    createIdeAgentExecutor.mockReturnValue({ execute, dispose })
    requestAiAgent.mockImplementation(async (_provider, _key, _messages, options) => {
      await options.executeTool({
        id: 'read',
        name: 'workspace_read_file',
        input: { path: 'README.md' },
        destructive: false,
      })
      await options.executeTool({
        id: 'write',
        name: 'workspace_write_file',
        input: { path: 'README.md', content: 'next' },
        destructive: true,
      })
      return { content: 'done', thinking: '' }
    })
    const approveTool = vi.fn().mockResolvedValue(true)
    await expect(runIdeAiAgent(provider, 'key', [], { approveTool })).resolves.toEqual({
      content: 'done',
      thinking: '',
    })
    expect(approveTool).toHaveBeenCalledTimes(2)
    expect(execute).toHaveBeenCalledTimes(2)
    expect(dispose).toHaveBeenCalled()
  })

  it('skips execution and reports failure when the approver declines', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: true })
    const dispose = vi.fn()
    createIdeAgentExecutor.mockReturnValue({ execute, dispose })
    const results: unknown[] = []
    requestAiAgent.mockImplementation(async (_provider, _key, _messages, options) => {
      results.push(await options.executeTool({ id: 'r', name: 'workspace_read_file', input: {}, destructive: false }))
      results.push(await options.executeTool({ id: 'w', name: 'workspace_write_file', input: {}, destructive: true }))
      return { content: '', thinking: '' }
    })
    await runIdeAiAgent(provider, 'key', [], { approveTool: vi.fn().mockResolvedValue(false) })
    expect(results).toEqual([
      { ok: false, error: { code: 'precondition_failed', message: 'user declined this tool action' } },
      { ok: false, error: { code: 'precondition_failed', message: 'user declined this tool action' } },
    ])
    expect(execute).not.toHaveBeenCalled()
    expect(dispose).toHaveBeenCalled()
  })
})

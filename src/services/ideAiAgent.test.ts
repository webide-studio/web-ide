import { describe, expect, it, vi } from 'vitest'

const requestAiAgent = vi.hoisted(() => vi.fn())
const createIdeAgentExecutor = vi.hoisted(() => vi.fn())
vi.mock('./aiClient', () => ({ requestAiAgent }))
vi.mock('./ideAgentTools', () => ({ ideAgentTools: [{ name: 'workspace_read_file', description: 'read', inputSchema: { type: 'object' } }, { name: 'workspace_write_file', description: 'write', inputSchema: { type: 'object' }, destructive: true }], createIdeAgentExecutor }))

import { runIdeAiAgent } from './ideAiAgent'

const provider = { id: 'p', name: 'P', protocol: 'openai-compatible' as const, baseUrl: 'https://api.example.test/v1', model: 'model-a' }

describe('IDE AI agent bridge', () => {
  it('executes safe tools and requires approval for destructive ones', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: true })
    const dispose = vi.fn()
    createIdeAgentExecutor.mockReturnValue({ execute, dispose })
    requestAiAgent.mockImplementation(async (_provider, _key, _messages, options) => {
      await options.executeTool({ id: 'read', name: 'workspace_read_file', input: { path: 'README.md' }, destructive: false })
      await options.executeTool({ id: 'write', name: 'workspace_write_file', input: { path: 'README.md', content: 'next' }, destructive: true })
      return 'done'
    })
    await expect(runIdeAiAgent(provider, 'key', [], { approveDestructiveTool: vi.fn().mockResolvedValue(false) })).resolves.toBe('done')
    expect(execute).toHaveBeenCalledTimes(1)
    expect(dispose).toHaveBeenCalled()
  })
})
